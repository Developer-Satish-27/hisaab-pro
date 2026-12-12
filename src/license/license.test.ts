import * as ed from '@noble/ed25519';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUP_IDS } from '../accounting/defaultGroups';
import { LimitExceededError } from '../core/errors';
import { closeAllDatabases } from '../data/db/dbManager';
import {
  commitLedgerImport,
  createCompany,
  createLedger,
  createLedgersBulk,
  exportFullCompanyBackup,
  listLedgers,
  updateLedger,
} from '../data/repositories';
import {
  buildSignedHeaderAndPayload,
  bytesToHexString,
  canonicalizeLicensePayload,
  computeChecksum4,
  decodeBase32,
  encodeBase32,
  encodeSignedLicenseFrame,
  formatLicenseKeyGroups,
  LICENSE_SIGNATURE_BYTES,
  type LicensePayload,
} from './codec';
import {
  activateLicenseKey,
  deactivateLicenseKey,
  hydrateLicenseState,
  resolveIsPremium,
} from './licenseService';
import { canCreateLedger, FREE_LEDGER_LIMIT, isPremium, setCachedEntitlement } from './limits';
import {
  buildUpiPaymentLink,
  buildWhatsAppPurchaseLink,
  LIFETIME_PURCHASE_CONFIG,
} from './purchaseConfig';
import { verifyLicenseKey } from './verify';

async function resetAllIndexedDbs() {
  setCachedEntitlement(null);
  closeAllDatabases();
  const dbs = await window.indexedDB.databases();
  for (const info of dbs) {
    if (info.name) await Dexie.delete(info.name);
  }
}

async function signTestLicenseKey(payload: LicensePayload, secretKey: Uint8Array): Promise<string> {
  const payloadBytes = canonicalizeLicensePayload(payload);
  const messageBytes = buildSignedHeaderAndPayload(payloadBytes);
  const signature = await ed.signAsync(messageBytes, secretKey);
  return encodeSignedLicenseFrame(messageBytes, signature);
}

describe('Phase 9 Ed25519 Offline License, Entitlements & 100-Ledger Limit', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
  });

  it('signs & verifies Base32 license key, tolerates formatting, and rejects tampered payload / wrong signature / bad checksum', async () => {
    const { secretKey, publicKey } = await ed.keygenAsync();
    const pubHex = bytesToHexString(publicKey);

    const payload: LicensePayload = {
      v: 1,
      licenseId: 'HP-TEST-001',
      plan: 'lifetime',
      issuedTo: 'Ramesh Traders',
      issuedAt: '2026-12-12',
    };
    const key = await signTestLicenseKey(payload, secretKey);
    expect(key.startsWith('HP1-')).toBe(true);

    // Valid verification (including lowercase / extra spaces copy-paste)
    const validRes = await verifyLicenseKey(`  ${key.toLowerCase()}  `, pubHex);
    expect(validRes.valid).toBe(true);
    if (validRes.valid) {
      expect(validRes.payload.issuedTo).toBe('Ramesh Traders');
      expect(validRes.payload.licenseId).toBe('HP-TEST-001');
      expect(validRes.payload.plan).toBe('lifetime');
    }

    // 1. Bad checksum (flip 1 Base32 character cleanly)
    const chars = key.split('');
    const idx = chars.length - 2;
    chars[idx] = chars[idx] === 'A' ? 'B' : 'A';
    const badChecksumRes = await verifyLicenseKey(chars.join(''), pubHex);
    expect(badChecksumRes.valid).toBe(false);
    if (!badChecksumRes.valid) {
      expect(badChecksumRes.errorCode).toBe('CHECKSUM_MISMATCH');
    }

    // 2. Wrong signature (signed by another keypair)
    const other = await ed.keygenAsync();
    const wrongSigKey = await signTestLicenseKey(payload, other.secretKey);
    const wrongSigRes = await verifyLicenseKey(wrongSigKey, pubHex);
    expect(wrongSigRes.valid).toBe(false);
    if (!wrongSigRes.valid) {
      expect(wrongSigRes.errorCode).toBe('INVALID_SIGNATURE');
    }

    // 3. Tampered payload with recomputed valid checksum -> rejected by Ed25519 signature!
    const rawDecoded = decodeBase32(key.slice(4));
    expect(rawDecoded).not.toBeNull();
    if (rawDecoded) {
      const msgEnd = rawDecoded.length - LICENSE_SIGNATURE_BYTES - 4;
      const mutated = new Uint8Array(rawDecoded);
      mutated[10] = (mutated[10] ?? 65) ^ 0x01; // flip payload bit
      const signedSlice = mutated.slice(0, msgEnd + LICENSE_SIGNATURE_BYTES);
      const recomputedSum = await computeChecksum4(signedSlice);
      mutated.set(recomputedSum, signedSlice.length);
      const tamperedKey = formatLicenseKeyGroups(encodeBase32(mutated));

      const tamperedRes = await verifyLicenseKey(tamperedKey, pubHex);
      expect(tamperedRes.valid).toBe(false);
      if (!tamperedRes.valid) {
        expect(tamperedRes.errorCode).toBe('INVALID_SIGNATURE');
      }
    }

    // 4. Empty or malformed keys
    expect((await verifyLicenseKey('', pubHex)).valid).toBe(false);
    expect((await verifyLicenseKey('HP1-INVALID!!', pubHex)).valid).toBe(false);
  });

  it('persists activation across restart, blocks 101st create & import on Free, never locks edits/backups, and unlocks unlimited ledgers on activation', async () => {
    const { secretKey, publicKey } = await ed.keygenAsync();
    const pubHex = bytesToHexString(publicKey);

    const company = await createCompany({
      name: 'Quota & Pro Co',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });

    // Free plan initially
    expect(isPremium()).toBe(false);
    expect(await resolveIsPremium(pubHex)).toBe(false);

    // Seed 98 ledgers -> 2 remaining slots
    const batch98 = Array.from({ length: 98 }, (_, i) => ({
      name: `Party ${String(i + 1)}`,
      groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
    }));
    await createLedgersBulk(company.dbName, batch98);

    // Excel/CSV import tries to add 5 ledgers -> Free plan imports only 2, skips 3!
    const importRes = await commitLedgerImport(company.dbName, {
      kind: 'ledgers',
      fileName: 'parties.csv',
      totalRows: 5,
      duplicateSkippedRows: 0,
      limitSkippedRows: 0,
      dryRunErrorsCount: 0,
      mode: 'skip_errors',
      items: Array.from({ length: 5 }, (_, i) => ({
        rowNumber: i + 2,
        name: `Import Party ${String(i + 1)}`,
        groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
        openingBalancePaise: 0,
        openingBalanceSide: 'Dr' as const,
        isBillWise: true,
      })),
    });
    expect(importRes.importedCount).toBe(2);
    expect(importRes.skippedCount).toBe(3);

    const ledgersAtLimit = await listLedgers(company.dbName);
    expect(canCreateLedger(ledgersAtLimit)).toBe(false);

    // 101st manual ledger blocked on Free plan
    await expect(
      createLedger(company.dbName, {
        name: 'Blocked 101st Ledger',
        groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      })
    ).rejects.toThrow(LimitExceededError);

    // Existing data remains readable, editable & exportable even at limit
    const userLedger = ledgersAtLimit.find((l) => !l.isSystem);
    expect(userLedger).toBeDefined();
    if (userLedger) {
      const updated = await updateLedger(company.dbName, userLedger.id, {
        alias: 'STILL-EDITABLE',
      });
      expect(updated.alias).toBe('STILL-EDITABLE');
    }
    const backup = await exportFullCompanyBackup(company.id);
    expect(backup.ledgers).toHaveLength(FREE_LEDGER_LIMIT + 2);

    // Activate valid signed Lifetime license offline
    const validKey = await signTestLicenseKey(
      {
        v: 1,
        licenseId: 'HP-LIVE-999',
        plan: 'lifetime',
        issuedTo: 'Suresh Distributors',
        issuedAt: '2026-12-12',
      },
      secretKey
    );
    const activated = await activateLicenseKey(validKey, pubHex);
    expect(activated.payload.issuedTo).toBe('Suresh Distributors');
    expect(isPremium()).toBe(true);

    // Simulate browser restart: clear memory cache & re-hydrate from IndexedDB
    setCachedEntitlement(null);
    expect(isPremium()).toBe(false);
    const rehydrated = await hydrateLicenseState(pubHex);
    expect(rehydrated?.payload.licenseId).toBe('HP-LIVE-999');
    expect(isPremium()).toBe(true);

    // Now 101st+ creation & import succeed without cap!
    const created101 = await createLedger(company.dbName, {
      name: 'Unlocked Ledger 101',
      groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
    });
    expect(created101.name).toBe('Unlocked Ledger 101');

    const postProImport = await commitLedgerImport(company.dbName, {
      kind: 'ledgers',
      fileName: 'more.csv',
      totalRows: 3,
      duplicateSkippedRows: 0,
      limitSkippedRows: 0,
      dryRunErrorsCount: 0,
      mode: 'skip_errors',
      items: Array.from({ length: 3 }, (_, i) => ({
        rowNumber: i + 2,
        name: `Pro Import ${String(i + 1)}`,
        groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
        openingBalancePaise: 0,
        openingBalanceSide: 'Dr' as const,
        isBillWise: true,
      })),
    });
    expect(postProImport.importedCount).toBe(3);

    // Deactivate removes persisted entitlement cleanly without locking existing 104 ledgers
    await deactivateLicenseKey();
    expect(isPremium()).toBe(false);
    expect((await listLedgers(company.dbName)).length).toBe(106);

    // Purchase config links build properly
    expect(buildUpiPaymentLink(LIFETIME_PURCHASE_CONFIG)).toContain('upi://pay?');
    expect(buildWhatsAppPurchaseLink(LIFETIME_PURCHASE_CONFIG)).toContain('https://wa.me/');
  });
});
