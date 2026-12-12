import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDefaultGroups } from '../accounting/defaultGroups';
import { createDefaultLedgers, createDefaultVoucherTypes } from '../accounting/defaultLedgers';
import { closeAllDatabases } from '../data/db/dbManager';
import { COMPANY_SCHEMA_VERSION } from '../data/db/companyDb';
import { createCompany } from '../data/repositories/companyRepository';
import { exportFullCompanyBackup } from '../data/repositories/backupRepository';
import {
  computeLockoutDurationMs,
  createAppLockConfig,
  enableOrUpdateAppLock,
  getAppLockConfig,
  shouldAutoLockOnInactivity,
  verifyAndUnlockApp,
  wipeAllLocalDataAndResetLock,
} from './appLock';
import {
  decryptAndInspectBackup,
  encryptBackupSnapshot,
  HPBACKUP_MAGIC,
  type EncryptedBackupEnvelopeV1,
} from './backupCrypto';
import {
  clearInMemoryDriveToken,
  deleteDriveBackup,
  downloadDriveBackup,
  getInMemoryDriveToken,
  GOOGLE_DRIVE_APPDATA_SCOPE,
  listDriveBackups,
  setInMemoryDriveTokenForSession,
  uploadEncryptedDriveBackup,
} from './googleDrive';
import { isIosSafariNotStandalone, shouldShowBackupReminder } from './storageSafety';

async function resetAllIndexedDbs() {
  closeAllDatabases();
  const dbs = await window.indexedDB.databases();
  for (const info of dbs) {
    if (info.name) await Dexie.delete(info.name);
  }
}

describe('Phase 8 Security: App Lock, AES-GCM Backup, Google Drive & Storage Safety', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
    clearInMemoryDriveToken();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
    clearInMemoryDriveToken();
  });

  it('encrypts & decrypts .hpbackup with PBKDF2 600k + AES-GCM-256 and rejects wrong passphrase or tampering', async () => {
    const company = await createCompany({
      name: 'Shield Traders',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      gstin: '27ABCDE1234F1Z0',
      features: { enableGst: true, enableInventory: true, enableBillWise: true },
    });

    const snapshot = await exportFullCompanyBackup(company.id);
    const encryptedBytes = await encryptBackupSnapshot(snapshot, 'SuperSecretPass!99');
    const envelope = JSON.parse(
      new TextDecoder().decode(encryptedBytes)
    ) as EncryptedBackupEnvelopeV1;

    expect(envelope.magic).toBe(HPBACKUP_MAGIC);
    expect(envelope.cipher).toBe('AES-256-GCM');
    expect(envelope.kdf).toBe('PBKDF2-SHA256');
    expect(envelope.iterations).toBeGreaterThanOrEqual(600_000);

    // Valid passphrase succeeds with verified SHA-256 checksum
    const preview = await decryptAndInspectBackup(encryptedBytes, 'SuperSecretPass!99');
    expect(preview.encrypted).toBe(true);
    expect(preview.checksumVerified).toBe(true);
    expect(preview.companyName).toBe('Shield Traders');
    expect(preview.counts.groups).toBe(28);
    expect(preview.counts.ledgers).toBe(2);

    // Wrong passphrase fails cleanly
    await expect(decryptAndInspectBackup(encryptedBytes, 'WrongPass123')).rejects.toThrow(
      /Wrong passphrase/
    );

    // Tampered checksum / corrupted envelope fails cleanly
    const tampered = new TextEncoder().encode(
      JSON.stringify({ ...envelope, sha256Hex: '0'.repeat(64) })
    );
    await expect(decryptAndInspectBackup(tampered, 'SuperSecretPass!99')).rejects.toThrow(
      /checksum mismatch/
    );

    await expect(
      decryptAndInspectBackup(new TextEncoder().encode('not-valid-backup'))
    ).rejects.toThrow(/corrupted/);
  });

  it('migrates legacy schema v1 unencrypted JSON backup cleanly up to v7', async () => {
    const now = '2025-04-01T00:00:00.000Z';
    const legacyV1 = {
      exportedAt: now,
      schemaVersion: 1,
      company: {
        id: 'legacy-comp-1',
        dbName: 'company_legacy-comp-1',
        name: 'Legacy Stores',
        nameKey: 'legacystores',
        address: 'Jaipur',
        state: 'Rajasthan',
        fyStartIso: '2025-04-01',
        booksBeginIso: '2025-04-01',
        currencySymbol: '₹',
        features: { enableGst: true, enableInventory: false, enableBillWise: true },
        createdAt: now,
        updatedAt: now,
      },
      financialYears: [
        {
          id: 'fy-25',
          label: '2025-26',
          startIso: '2025-04-01',
          endIso: '2026-03-31',
          isActive: true,
          createdAt: now,
        },
      ],
      groups: createDefaultGroups(now),
      ledgers: createDefaultLedgers(now),
      voucherTypes: createDefaultVoucherTypes().slice(0, 4),
      vouchers: [
        {
          id: 'v-old-1',
          voucherTypeId: 'vtype_payment',
          voucherNumber: 'PMT/2025-26/0001',
          dateIso: '2025-05-01',
          financialYearId: 'fy-25',
          narration: 'Old v1 payment without isDeleted',
          status: 'posted',
          createdAt: now,
          updatedAt: now,
        },
      ],
      voucherEntries: [],
      billRefs: [],
      auditLog: [],
    };

    const preview = await decryptAndInspectBackup(
      new TextEncoder().encode(JSON.stringify(legacyV1))
    );
    expect(preview.sourceSchemaVersion).toBe(1);
    expect(preview.migratedToSchemaVersion).toBe(COMPANY_SCHEMA_VERSION);
    expect(preview.snapshot.vouchers[0]?.isDeleted).toBe(false);
    expect(preview.snapshot.voucherCounters.length).toBeGreaterThan(0);
    expect(preview.snapshot.godowns.length).toBe(1);
    expect(preview.snapshot.gstRates.length).toBeGreaterThanOrEqual(4);
    expect(preview.snapshot.tdsNatures.length).toBeGreaterThanOrEqual(4);
  });

  it('enforces App Lock PBKDF2 hashing, failed-attempt throttling, inactivity timer & Forgot-PIN wipe', async () => {
    const rawCfg = await createAppLockConfig({ mode: 'pin', secret: '1234', autoLockMinutes: 5 });
    expect(rawCfg.iterations).toBeGreaterThanOrEqual(600_000);

    await enableOrUpdateAppLock({ mode: 'pin', secret: '1234', autoLockMinutes: 5 });
    expect((await getAppLockConfig())?.enabled).toBe(true);

    // 3 wrong attempts allowed without cooldown, 4th triggers 15s lockout
    expect(computeLockoutDurationMs(3)).toBe(0);
    expect(computeLockoutDurationMs(4)).toBe(15_000);
    expect(computeLockoutDurationMs(5)).toBe(30_000);

    const t0 = 1_700_000_000_000;
    for (let i = 1; i <= 3; i++) {
      const r = await verifyAndUnlockApp('9999', t0 + i);
      expect(r.ok).toBe(false);
      expect(r.throttled).toBe(false);
    }
    const r4 = await verifyAndUnlockApp('9999', t0 + 10);
    expect(r4.ok).toBe(false);
    expect(r4.throttled).toBe(true);
    expect(r4.remainingLockoutMs).toBe(15_000);

    // Even the right PIN is blocked until cooldown elapses
    const blocked = await verifyAndUnlockApp('1234', t0 + 5_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.throttled).toBe(true);

    // Right PIN after cooldown unlocks & resets failure counter
    const ok = await verifyAndUnlockApp('1234', t0 + 20_000);
    expect(ok.ok).toBe(true);
    expect(ok.failedAttempts).toBe(0);

    // Inactivity timer logic
    expect(
      shouldAutoLockOnInactivity({
        enabled: true,
        autoLockMinutes: 5,
        lastActivityMs: 0,
        nowMs: 299_999,
      })
    ).toBe(false);
    expect(
      shouldAutoLockOnInactivity({
        enabled: true,
        autoLockMinutes: 5,
        lastActivityMs: 0,
        nowMs: 300_000,
      })
    ).toBe(true);
    expect(
      shouldAutoLockOnInactivity({
        enabled: true,
        autoLockMinutes: 0,
        lastActivityMs: 0,
        nowMs: 99_999_999,
      })
    ).toBe(false);

    // Forgot-PIN wipe resets registry & company data
    await createCompany({
      name: 'Temp Wipe Co',
      state: 'Delhi',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });
    await wipeAllLocalDataAndResetLock();
    expect(await getAppLockConfig()).toBeNull();
  });

  it('manages Google Drive appdata uploads, retention pruning, listing, download & delete with RAM-only token', async () => {
    expect(GOOGLE_DRIVE_APPDATA_SCOPE).toBe('https://www.googleapis.com/auth/drive.appdata');
    setInMemoryDriveTokenForSession('fake-access-token', 3600);
    expect(getInMemoryDriveToken()).toBe('fake-access-token');

    const storedFiles: {
      id: string;
      name: string;
      modifiedTime: string;
      size: number;
      bytes: Uint8Array;
    }[] = [
      {
        id: 'f1',
        name: 'b1.hpbackup',
        modifiedTime: '2026-12-01T00:00:00Z',
        size: 10,
        bytes: new Uint8Array([1]),
      },
      {
        id: 'f2',
        name: 'b2.hpbackup',
        modifiedTime: '2026-12-02T00:00:00Z',
        size: 10,
        bytes: new Uint8Array([2]),
      },
    ];

    const mockFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      if (url.includes('/upload/drive/v3/files') && method === 'POST') {
        const entry = {
          id: 'f3',
          name: 'b3.hpbackup',
          modifiedTime: '2026-12-12T00:00:00Z',
          size: 4,
          bytes: new Uint8Array([9, 8, 7, 6]),
        };
        storedFiles.unshift(entry);
        return Promise.resolve(new Response(JSON.stringify(entry), { status: 200 }));
      }
      if (url.includes('spaces=appDataFolder') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ files: storedFiles }), { status: 200 })
        );
      }
      if (url.includes('?alt=media') && method === 'GET') {
        return Promise.resolve(new Response(new Uint8Array([9, 8, 7, 6]), { status: 200 }));
      }
      if (method === 'DELETE') {
        const id = url.split('/').pop() ?? '';
        const idx = storedFiles.findIndex((f) => f.id === id);
        if (idx >= 0) storedFiles.splice(idx, 1);
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(new Response('Not Found', { status: 404 }));
    };

    const res = await uploadEncryptedDriveBackup({
      accessToken: 'fake-access-token',
      filename: 'b3.hpbackup',
      bytes: new Uint8Array(new ArrayBuffer(4)),
      retentionLimit: 2,
      fetchImpl: mockFetch,
    });
    expect(res.uploaded.id).toBe('f3');
    expect(res.prunedIds).toEqual(['f2']);

    const list = await listDriveBackups('fake-access-token', mockFetch);
    expect(list.map((f) => f.id)).toEqual(['f3', 'f1']);

    const downloaded = await downloadDriveBackup('fake-access-token', 'f3', mockFetch);
    expect(Array.from(downloaded)).toEqual([9, 8, 7, 6]);

    await deleteDriveBackup('fake-access-token', 'f1', mockFetch);
    expect(storedFiles.map((f) => f.id)).toEqual(['f3']);
  });

  it('detects iOS Safari non-standalone mode and 7-day backup reminder accurately', () => {
    expect(
      isIosSafariNotStandalone({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        displayModeStandalone: false,
        navigatorStandalone: false,
      })
    ).toBe(true);
    expect(
      isIosSafariNotStandalone({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        displayModeStandalone: true,
        navigatorStandalone: false,
      })
    ).toBe(false);

    const now = Date.parse('2026-12-12T00:00:00Z');
    expect(
      shouldShowBackupReminder({
        hasCompanies: true,
        lastBackupAtIso: '2026-12-06T00:00:00Z',
        nowMs: now,
        thresholdDays: 7,
      })
    ).toBe(false);
    expect(
      shouldShowBackupReminder({
        hasCompanies: true,
        lastBackupAtIso: '2026-12-04T00:00:00Z',
        nowMs: now,
        thresholdDays: 7,
      })
    ).toBe(true);
  });
});
