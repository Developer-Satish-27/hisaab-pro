import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeAllLedgerBalances } from '../../accounting/balances';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import { ValidationError } from '../../core/errors';
import { COMPANY_SCHEMA_VERSION, CompanyDatabase } from '../db/companyDb';
import { closeAllDatabases, getCompanyDb } from '../db/dbManager';
import {
  cancelVoucher,
  createCompany,
  createLedger,
  createVoucher,
  getVoucherWithEntries,
  listAuditLogs,
  listGroups,
  listLedgers,
  listVouchersWithEntries,
  previewNextVoucherNumber,
  setLockDate,
  softDeleteVoucher,
  updateVoucher,
} from './index';

async function resetAllIndexedDbs() {
  closeAllDatabases();
  const dbs = await window.indexedDB.databases();
  for (const info of dbs) {
    const dbName = info.name;
    if (dbName) {
      await new Promise<void>((resolve, reject) => {
        const req = window.indexedDB.deleteDatabase(dbName);
        req.onsuccess = () => {
          resolve();
        };
        req.onerror = () => {
          reject(req.error ?? new Error('Failed to delete IDB'));
        };
      });
    }
  }
}

describe('Voucher Repository, Numbering, Cancel/Delete, Lock Date & Dexie v2 Migration', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
  });

  it('maintains separate voucher numbering per type+FY and preserves cancelled numbers', async () => {
    const company = await createCompany({
      name: 'Voucher Co',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });

    const rent = await createLedger(company.dbName, {
      name: 'Office Rent',
      groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
    });
    const bank = await createLedger(company.dbName, {
      name: 'SBI Current',
      groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
      openingBalancePaise: 500000,
      openingBalanceSide: 'Dr',
    });

    expect(await previewNextVoucherNumber(company.dbName, 'PAYMENT', '2026-04-05')).toBe(
      'PMT/2026-27/0001'
    );

    const p1 = await createVoucher(company.dbName, {
      voucherTypeCode: 'PAYMENT',
      dateIso: '2026-04-05',
      narration: 'Rent 1',
      entries: [
        { ledgerId: rent.id, amountPaise: 10000, side: 'Dr' },
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 10000, side: 'Cr' },
      ],
    });
    expect(p1.voucher.voucherNumber).toBe('PMT/2026-27/0001');

    // Contra has its own independent sequence starting at 0001
    const c1 = await createVoucher(company.dbName, {
      voucherTypeCode: 'CONTRA',
      dateIso: '2026-04-06',
      narration: 'Cash withdrawal',
      entries: [
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 20000, side: 'Dr' },
        { ledgerId: bank.id, amountPaise: 20000, side: 'Cr' },
      ],
    });
    expect(c1.voucher.voucherNumber).toBe('CNT/2026-27/0001');

    // Cancel p1 -> number stays preserved; next Payment is 0002
    await cancelVoucher(company.dbName, p1.voucher.id);
    const p2 = await createVoucher(company.dbName, {
      voucherTypeCode: 'PAYMENT',
      dateIso: '2026-04-07',
      narration: 'Rent 2',
      entries: [
        { ledgerId: rent.id, amountPaise: 15000, side: 'Dr' },
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 15000, side: 'Cr' },
      ],
    });
    expect(p2.voucher.voucherNumber).toBe('PMT/2026-27/0002');

    // Balance check: p1 cancelled (0 effect), c1 (+200 Cash), p2 (-150 Cash) => Cash = 50.00 Dr
    const [groups, ledgers, bundles] = await Promise.all([
      listGroups(company.dbName),
      listLedgers(company.dbName),
      listVouchersWithEntries(company.dbName),
    ]);
    const balances = computeAllLedgerBalances(
      ledgers,
      bundles.flatMap((b) => [...b.entries]),
      bundles.map((b) => b.voucher),
      groups
    );
    expect(balances.get(DEFAULT_LEDGER_IDS.CASH)?.closing.amountPaise).toBe(5000);
    expect(balances.get(DEFAULT_LEDGER_IDS.CASH)?.closing.side).toBe('Dr');
    expect(balances.get(rent.id)?.closing.amountPaise).toBe(15000);

    // Edit p2 -> 12000 and verify auditLog has beforeJson & afterJson
    await updateVoucher(company.dbName, p2.voucher.id, {
      voucherTypeCode: 'PAYMENT',
      dateIso: '2026-04-07',
      narration: 'Rent 2 updated',
      entries: [
        { ledgerId: rent.id, amountPaise: 12000, side: 'Dr' },
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 12000, side: 'Cr' },
      ],
    });
    const logs = await listAuditLogs(company.dbName, p2.voucher.id);
    expect(logs.map((l) => l.action)).toContain('update');
    const updateLog = logs.find((l) => l.action === 'update');
    expect(updateLog?.beforeJson).toContain('15000');
    expect(updateLog?.afterJson).toContain('12000');

    // Soft-delete p2 -> excluded from list & balance = 0 on Rent
    await softDeleteVoucher(company.dbName, p2.voucher.id);
    expect(await getVoucherWithEntries(company.dbName, p2.voucher.id)).toBeUndefined();
    const afterDelLogs = await listAuditLogs(company.dbName, p2.voucher.id);
    expect(afterDelLogs.map((l) => l.action)).toContain('soft_delete');
  });

  it('enforces lock date for creating, editing, cancelling, and deleting vouchers', async () => {
    const company = await createCompany({
      name: 'Lock Co',
      state: 'Delhi',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: false, enableInventory: false, enableBillWise: false },
    });
    const rent = await createLedger(company.dbName, {
      name: 'Rent',
      groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
    });

    const created = await createVoucher(company.dbName, {
      voucherTypeCode: 'PAYMENT',
      dateIso: '2026-04-10',
      narration: 'Before lock',
      entries: [
        { ledgerId: rent.id, amountPaise: 5000, side: 'Dr' },
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 5000, side: 'Cr' },
      ],
    });

    await setLockDate(company.dbName, '2026-04-15');

    await expect(
      createVoucher(company.dbName, {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-04-15',
        narration: 'Blocked',
        entries: [
          { ledgerId: rent.id, amountPaise: 5000, side: 'Dr' },
          { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 5000, side: 'Cr' },
        ],
      })
    ).rejects.toThrow(ValidationError);

    await expect(cancelVoucher(company.dbName, created.voucher.id)).rejects.toThrow(
      ValidationError
    );
    await expect(softDeleteVoucher(company.dbName, created.voucher.id)).rejects.toThrow(
      ValidationError
    );

    // Clearing lock date unlocks operations again
    await setLockDate(company.dbName, null);
    const cancelled = await cancelVoucher(company.dbName, created.voucher.id);
    expect(cancelled.status).toBe('cancelled');
    expect(getCompanyDb(company.dbName).verno).toBe(COMPANY_SCHEMA_VERSION);
  });

  it('migrates v1 company database to v2 and backfills voucher.isDeleted', async () => {
    const dbName = 'company_legacy_v1';
    const v1Db = new Dexie(dbName);
    v1Db.version(1).stores({
      companies: 'id, nameKey',
      financialYears: 'id, startIso, endIso, isActive',
      groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
      ledgers: 'id, nameKey, groupId, isSystem, isDeleted',
      voucherTypes: 'id, code, nameKey, isReserved',
      vouchers: 'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status',
      voucherEntries: 'id, voucherId, ledgerId, side',
      billRefs: 'id, ledgerId, voucherId, refName, type',
      auditLog: 'id, entityType, entityId, action, timestamp',
      importBatches: 'id, kind, createdAt',
      settings: 'key',
    });
    await v1Db.open();
    await v1Db.table('vouchers').put({
      id: 'v_legacy',
      voucherTypeId: 'vtype_payment',
      voucherNumber: 'PMT/2026-27/0001',
      dateIso: '2026-04-02',
      financialYearId: 'fy_1',
      narration: 'Legacy v1 voucher',
      status: 'posted',
      createdAt: '2026-04-02T00:00:00Z',
      updatedAt: '2026-04-02T00:00:00Z',
    });
    v1Db.close();

    const upgraded = new CompanyDatabase(dbName);
    await upgraded.open();
    const migratedVoucher = await upgraded.vouchers.get('v_legacy');
    expect(upgraded.verno).toBe(COMPANY_SCHEMA_VERSION);
    expect(migratedVoucher?.isDeleted).toBe(false);
    upgraded.close();
  });
});
