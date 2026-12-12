import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import { ValidationError } from '../../core/errors';
import { closeAllDatabases } from '../db/dbManager';
import {
  commitLedgerImport,
  commitVoucherImport,
  createCompany,
  createLedger,
  createVoucher,
  listImportBatches,
  listLedgers,
  listVouchersWithEntries,
  undoImportBatch,
  undoLastImportBatch,
} from './index';

async function resetAllIndexedDbs() {
  closeAllDatabases();
  const dbs = await window.indexedDB.databases();
  for (const info of dbs) {
    if (info.name) {
      await new Promise<void>((resolve, reject) => {
        const req = window.indexedDB.deleteDatabase(info.name ?? '');
        req.onsuccess = () => {
          resolve();
        };
        req.onerror = () => {
          reject(req.error ?? new Error('IDB delete failed'));
        };
      });
    }
  }
}

describe('Import Repository — Atomic Commit, Batch Tagging & Safe Undo', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
  });

  it('commits atomically (nothing written on mid-batch conflict in strict mode) and supports Undo with dependent voucher warning', async () => {
    const company = await createCompany({
      name: 'Atomic Import Co',
      state: 'Gujarat',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: false, enableInventory: false, enableBillWise: true },
    });

    await createLedger(company.dbName, {
      name: 'Existing Bank',
      groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
    });

    // Strict atomic mode must roll back everything if any item conflicts mid-batch
    await expect(
      commitLedgerImport(company.dbName, {
        kind: 'ledgers',
        fileName: 'conflict.xlsx',
        totalRows: 2,
        duplicateSkippedRows: 0,
        limitSkippedRows: 0,
        dryRunErrorsCount: 0,
        mode: 'atomic_strict',
        items: [
          {
            rowNumber: 2,
            name: 'Fresh Expense',
            groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
            openingBalancePaise: 0,
            openingBalanceSide: 'Dr',
            isBillWise: false,
          },
          {
            rowNumber: 3,
            name: 'Existing Bank', // conflict in DB
            groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
            openingBalancePaise: 0,
            openingBalanceSide: 'Dr',
            isBillWise: false,
          },
        ],
      })
    ).rejects.toThrow(ValidationError);

    const afterRollback = await listLedgers(company.dbName);
    expect(afterRollback.some((l) => l.name === 'Fresh Expense')).toBe(false);
    expect(await listImportBatches(company.dbName)).toHaveLength(0);

    // Valid import succeeds and tags importBatchId
    const committed = await commitLedgerImport(company.dbName, {
      kind: 'ledgers',
      fileName: 'ledgers.xlsx',
      totalRows: 1,
      duplicateSkippedRows: 0,
      limitSkippedRows: 0,
      dryRunErrorsCount: 0,
      mode: 'atomic_strict',
      items: [
        {
          rowNumber: 2,
          name: 'Travel Expense',
          groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
          openingBalancePaise: 0,
          openingBalanceSide: 'Dr',
          isBillWise: false,
        },
      ],
    });

    const allLedgers = await listLedgers(company.dbName);
    const travel = allLedgers.find((l) => l.name === 'Travel Expense');
    expect(travel?.importBatchId).toBe(committed.batch.id);

    // Create a Payment voucher using imported ledger -> Undo must warn first!
    await createVoucher(company.dbName, {
      voucherTypeCode: 'PAYMENT',
      dateIso: '2026-04-10',
      narration: 'Bus ticket',
      entries: [
        { ledgerId: travel?.id ?? '', amountPaise: 50000, side: 'Dr' },
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 50000, side: 'Cr' },
      ],
    });

    const warnUndo = await undoLastImportBatch(company.dbName);
    expect(warnUndo?.undone).toBe(false);
    expect(warnUndo?.warningCode).toBe('DEPENDENT_VOUCHERS_EXIST');
    expect(warnUndo?.dependentVoucherNumbers).toContain('PMT/2026-27/0001');

    // Force undo soft-deletes both dependent voucher & batch ledger cleanly
    const forced = await undoImportBatch(company.dbName, committed.batch.id, {
      forceCascade: true,
    });
    expect(forced.undone).toBe(true);
    expect((await listLedgers(company.dbName)).some((l) => l.name === 'Travel Expense')).toBe(
      false
    );
    expect(await listVouchersWithEntries(company.dbName)).toHaveLength(0);
  });

  it('commits grouped flat vouchers atomically and reverts them on Undo', async () => {
    const company = await createCompany({
      name: 'Voucher Batch Co',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: false, enableInventory: false, enableBillWise: true },
    });
    const exp = await createLedger(company.dbName, {
      name: 'Printing Expense',
      groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
    });

    const res = await commitVoucherImport(company.dbName, {
      fileName: 'vouchers.csv',
      totalRows: 2,
      duplicateSkippedVouchers: 0,
      dryRunErrorsCount: 0,
      mode: 'atomic_strict',
      vouchers: [
        {
          groupKey: 'PAYMENT__2026-04-05__pmt-imp-1',
          rowNumbers: [2, 3],
          draft: {
            voucherTypeCode: 'PAYMENT',
            dateIso: '2026-04-05',
            voucherNumber: 'PMT-IMP-1',
            narration: 'Stationery print',
            entries: [
              { ledgerId: exp.id, amountPaise: 30000, side: 'Dr' },
              { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 30000, side: 'Cr' },
            ],
          },
        },
      ],
    });

    expect(res.importedCount).toBe(1);
    expect(await listVouchersWithEntries(company.dbName)).toHaveLength(1);

    const undone = await undoLastImportBatch(company.dbName);
    expect(undone?.undone).toBe(true);
    expect(await listVouchersWithEntries(company.dbName)).toHaveLength(0);
  });
});
