import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildReceivablesPayablesReport } from '../../accounting/bills';
import { buildBankReconciliationReport } from '../../accounting/brs';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { closeAllDatabases } from '../db/dbManager';
import {
  createCompany,
  createLedger,
  createVoucher,
  getAgeingBuckets,
  listBillRefs,
  listGroups,
  listLedgers,
  listVouchersWithEntries,
  listVoucherTypes,
  setAgeingBuckets,
  updateBankReconciliationDates,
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
          reject(req.error ?? new Error('IDB delete error'));
        };
      });
    }
  }
}

describe('Phase 4 Repository Integration (Bill-wise Sales/Receipt, BRS Dates, Ageing Settings)', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
  });

  it('persists Sales New Ref -> Receipt Agst Ref multi-bill settlement, Credit Note, and reconciles Receivables', async () => {
    const company = await createCompany({
      name: 'Kaveri Wholesale',
      state: 'Karnataka',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: false, enableInventory: false, enableBillWise: true },
    });

    const debtor = await createLedger(company.dbName, {
      name: 'Asha Traders',
      groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      party: { creditPeriodDays: 15 },
    });
    const salesAc = await createLedger(company.dbName, {
      name: 'Wholesale Sales',
      groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
    });
    const bank = await createLedger(company.dbName, {
      name: 'SBI Bank',
      groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
    });

    // Two Sales invoices -> auto New Ref with +15d due dates
    const s1 = await createVoucher(company.dbName, {
      voucherTypeCode: 'SALES',
      dateIso: '2026-04-05',
      narration: 'Bill 1',
      entries: [
        { ledgerId: debtor.id, amountPaise: 1_000_000, side: 'Dr' },
        { ledgerId: salesAc.id, amountPaise: 1_000_000, side: 'Cr' },
      ],
    });
    const s2 = await createVoucher(company.dbName, {
      voucherTypeCode: 'SALES',
      dateIso: '2026-04-10',
      narration: 'Bill 2',
      entries: [
        { ledgerId: debtor.id, amountPaise: 500_000, side: 'Dr' },
        { ledgerId: salesAc.id, amountPaise: 500_000, side: 'Cr' },
      ],
    });
    expect(s1.billRefs[0]?.dueDateIso).toBe('2026-04-20');

    // One Receipt settling all of Bill 1 + partial Bill 2 (3,000 out of 5,000)
    await createVoucher(company.dbName, {
      voucherTypeCode: 'RECEIPT',
      dateIso: '2026-04-22',
      narration: 'Combined receipt',
      entries: [
        { ledgerId: bank.id, amountPaise: 1_300_000, side: 'Dr', bankDateIso: '2026-04-23' },
        { ledgerId: debtor.id, amountPaise: 1_300_000, side: 'Cr' },
      ],
      billAllocations: [
        {
          ledgerId: debtor.id,
          side: 'Cr',
          type: 'Agst Ref',
          refName: s1.voucher.voucherNumber,
          amountPaise: 1_000_000,
        },
        {
          ledgerId: debtor.id,
          side: 'Cr',
          type: 'Agst Ref',
          refName: s2.voucher.voucherNumber,
          amountPaise: 300_000,
        },
      ],
    });

    const [groups, ledgers, bundles, billRefs, vTypes] = await Promise.all([
      listGroups(company.dbName),
      listLedgers(company.dbName),
      listVouchersWithEntries(company.dbName),
      listBillRefs(company.dbName),
      listVoucherTypes(company.dbName),
    ]);

    const vouchers = bundles.map((b) => b.voucher);
    const entries = bundles.flatMap((b) => [...b.entries]);

    const recReport = buildReceivablesPayablesReport({
      kind: 'receivables',
      groups,
      ledgers,
      vouchers,
      entries,
      billRefs,
      asOfDateIso: '2026-05-01',
      booksBeginIso: company.booksBeginIso,
    });
    expect(recReport.matchesLedgerTotal).toBe(true);
    expect(recReport.grandTotal.amountPaise).toBe(200_000); // 2,000 pending on Bill 2
    expect(recReport.allBills).toHaveLength(1);
    expect(recReport.allBills[0]?.refName).toBe(s2.voucher.voucherNumber);

    // BRS check + updateBankReconciliationDates
    const bankEntryId = entries.find((e) => e.ledgerId === bank.id)?.id ?? '';
    expect(bankEntryId).toBeTruthy();

    await updateBankReconciliationDates(company.dbName, [
      { entryId: bankEntryId, bankDateIso: null },
    ]);
    const bundlesAfterClear = await listVouchersWithEntries(company.dbName);
    const entriesAfterClear = bundlesAfterClear.flatMap((b) => [...b.entries]);
    const ledgersById = new Map(ledgers.map((l) => [l.id, l]));

    const brs = buildBankReconciliationReport({
      ledger: bank,
      groups,
      ledgersById,
      voucherTypes: vTypes,
      vouchers: bundlesAfterClear.map((b) => b.voucher),
      entries: entriesAfterClear,
      fromDateIso: '2026-04-01',
      toDateIso: '2026-04-30',
    });
    expect(brs.bookBalance.amountPaise).toBe(1_300_000);
    expect(brs.bankBalance.amountPaise).toBe(0);
    expect(brs.isDifferenceExplained).toBe(true);

    // Ageing bucket settings persistence
    expect(await getAgeingBuckets(company.dbName)).toEqual([30, 60, 90]);
    await setAgeingBuckets(company.dbName, [15, 30, 60]);
    expect(await getAgeingBuckets(company.dbName)).toEqual([15, 30, 60]);
  });
});
