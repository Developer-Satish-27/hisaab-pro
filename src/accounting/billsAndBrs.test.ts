import { describe, expect, it } from 'vitest';
import {
  buildAgeingBucketDefinitions,
  buildReceivablesPayablesReport,
  classifyAgeBucketIndex,
  computeDueDateIso,
  normalizeAgeingBoundaries,
} from './bills';
import { buildBankReconciliationReport, suggestBankMatches } from './brs';
import { createDefaultGroups } from './defaultGroups';
import { createDefaultLedgers } from './defaultLedgers';
import { DEFAULT_GROUP_IDS } from './defaultGroups';
import { DEFAULT_LEDGER_IDS } from './defaultLedgers';
import type {
  BillRefRecord,
  CompanyRecord,
  FinancialYearRecord,
  LedgerRecord,
  VoucherEntryRecord,
  VoucherRecord,
  VoucherTypeRecord,
} from './types';
import { validateVoucher } from './vouchers';

const company: CompanyRecord = {
  id: 'cmp_1',
  dbName: 'company_cmp_1',
  name: 'Desi Traders',
  nameKey: 'desi traders',
  address: 'Mumbai',
  state: 'Maharashtra',
  fyStartIso: '2026-04-01',
  booksBeginIso: '2026-04-01',
  currencySymbol: '₹',
  features: { enableGst: true, enableInventory: false, enableBillWise: true },
  createdAt: '2026-04-01T00:00:00Z',
  updatedAt: '2026-04-01T00:00:00Z',
};

const fys: FinancialYearRecord[] = [
  {
    id: 'fy_1',
    label: '2026-27',
    startIso: '2026-04-01',
    endIso: '2027-03-31',
    isActive: true,
    createdAt: '2026-04-01T00:00:00Z',
  },
];

const groups = createDefaultGroups('2026-04-01T00:00:00Z');
const baseLedgers = createDefaultLedgers('2026-04-01T00:00:00Z');

function makeLedger(id: string, name: string, groupId: string, creditPeriodDays = 0): LedgerRecord {
  return {
    id,
    name,
    nameKey: name.toLowerCase(),
    groupId,
    openingBalancePaise: 0,
    openingBalanceSide: 'Dr',
    isBillWise:
      groupId === DEFAULT_GROUP_IDS.SUNDRY_DEBTORS ||
      groupId === DEFAULT_GROUP_IDS.SUNDRY_CREDITORS,
    isSystem: false,
    isDeleted: false,
    party: creditPeriodDays > 0 ? { creditPeriodDays } : undefined,
    createdAt: '2026-04-01T00:00:00Z',
    updatedAt: '2026-04-01T00:00:00Z',
  };
}

const debtorA = makeLedger('l_deb_a', 'Rohan Enterprises', DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, 30);
const debtorB = makeLedger('l_deb_b', 'Meera Stores', DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, 15);
const creditorA = makeLedger(
  'l_cred_a',
  'Bharat Wholesale',
  DEFAULT_GROUP_IDS.SUNDRY_CREDITORS,
  30
);
const salesAc = makeLedger('l_sales', 'Local Sales', DEFAULT_GROUP_IDS.SALES_ACCOUNTS);
const purchaseAc = makeLedger('l_purch', 'Local Purchase', DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS);
const bankAc = makeLedger('l_bank', 'HDFC Current', DEFAULT_GROUP_IDS.BANK_ACCOUNTS);

const allLedgers = [...baseLedgers, debtorA, debtorB, creditorA, salesAc, purchaseAc, bankAc];

const vTypes: VoucherTypeRecord[] = [
  {
    id: 'vt_sls',
    code: 'SALES',
    name: 'Sales',
    nameKey: 'sales',
    isReserved: true,
    numberingPrefix: 'SLS/',
    nextNumber: 1,
  },
  {
    id: 'vt_pur',
    code: 'PURCHASE',
    name: 'Purchase',
    nameKey: 'purchase',
    isReserved: true,
    numberingPrefix: 'PUR/',
    nextNumber: 1,
  },
  {
    id: 'vt_rct',
    code: 'RECEIPT',
    name: 'Receipt',
    nameKey: 'receipt',
    isReserved: true,
    numberingPrefix: 'RCT/',
    nextNumber: 1,
  },
  {
    id: 'vt_pmt',
    code: 'PAYMENT',
    name: 'Payment',
    nameKey: 'payment',
    isReserved: true,
    numberingPrefix: 'PMT/',
    nextNumber: 1,
  },
  {
    id: 'vt_cn',
    code: 'CREDIT_NOTE',
    name: 'Credit Note',
    nameKey: 'credit note',
    isReserved: true,
    numberingPrefix: 'CN/',
    nextNumber: 1,
  },
  {
    id: 'vt_dn',
    code: 'DEBIT_NOTE',
    name: 'Debit Note',
    nameKey: 'debit note',
    isReserved: true,
    numberingPrefix: 'DN/',
    nextNumber: 1,
  },
];

describe('Phase 4 Voucher Rules (Sales, Purchase, Credit Note, Debit Note & Bill Allocations)', () => {
  it('validates Sales, Purchase, Credit Note, Debit Note ledger roles and rejects mismatches', () => {
    const ctx = { company, financialYears: fys, groups, ledgers: allLedgers };

    // Valid Sales (Debtor Dr, Sales Cr) & Cash Sales
    expect(
      validateVoucher(
        {
          voucherTypeCode: 'SALES',
          dateIso: '2026-04-10',
          narration: 'Sale to Rohan',
          entries: [
            { ledgerId: debtorA.id, amountPaise: 50000, side: 'Dr' },
            { ledgerId: salesAc.id, amountPaise: 50000, side: 'Cr' },
          ],
        },
        ctx
      ).valid
    ).toBe(true);

    // Invalid Sales: Cash on Cr side
    const badSales = validateVoucher(
      {
        voucherTypeCode: 'SALES',
        dateIso: '2026-04-10',
        narration: 'Bad sale',
        entries: [
          { ledgerId: debtorA.id, amountPaise: 50000, side: 'Dr' },
          { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 50000, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(badSales.valid).toBe(false);
    expect(badSales.errors.map((e) => e.code)).toContain('SALES_CR_MUST_BE_SALES');

    // Valid Purchase
    expect(
      validateVoucher(
        {
          voucherTypeCode: 'PURCHASE',
          dateIso: '2026-04-11',
          narration: 'Purchase from Bharat',
          entries: [
            { ledgerId: purchaseAc.id, amountPaise: 80000, side: 'Dr' },
            { ledgerId: creditorA.id, amountPaise: 80000, side: 'Cr' },
          ],
        },
        ctx
      ).valid
    ).toBe(true);

    // Valid Credit Note (Sales return) & Debit Note (Purchase return)
    expect(
      validateVoucher(
        {
          voucherTypeCode: 'CREDIT_NOTE',
          dateIso: '2026-04-12',
          narration: 'Goods returned by Rohan',
          entries: [
            { ledgerId: salesAc.id, amountPaise: 10000, side: 'Dr' },
            { ledgerId: debtorA.id, amountPaise: 10000, side: 'Cr' },
          ],
        },
        ctx
      ).valid
    ).toBe(true);

    expect(
      validateVoucher(
        {
          voucherTypeCode: 'DEBIT_NOTE',
          dateIso: '2026-04-12',
          narration: 'Purchase return to Bharat',
          entries: [
            { ledgerId: creditorA.id, amountPaise: 20000, side: 'Dr' },
            { ledgerId: purchaseAc.id, amountPaise: 20000, side: 'Cr' },
          ],
        },
        ctx
      ).valid
    ).toBe(true);

    // Bill allocation sum mismatch + empty refName + invalid bankDate
    const badAlloc = validateVoucher(
      {
        voucherTypeCode: 'RECEIPT',
        dateIso: '2026-04-15',
        narration: 'Partial',
        entries: [
          { ledgerId: bankAc.id, amountPaise: 40000, side: 'Dr', bankDateIso: 'bad-date' },
          { ledgerId: debtorA.id, amountPaise: 40000, side: 'Cr' },
        ],
        billAllocations: [
          {
            ledgerId: debtorA.id,
            side: 'Cr',
            type: 'Agst Ref',
            refName: '',
            amountPaise: 25000,
          },
        ],
      },
      ctx
    );
    expect(badAlloc.valid).toBe(false);
    expect(badAlloc.errors.map((e) => e.code)).toContain('INVALID_BANK_DATE');
    expect(badAlloc.errors.map((e) => e.code)).toContain('BILL_REF_REQUIRED');
    expect(badAlloc.errors.map((e) => e.code)).toContain('BILL_ALLOCATION_MISMATCH');
  });
});

describe('Bill-wise Settlement, Ageing Boundaries & Debtors Reconciliation', () => {
  it('handles full, partial, advance, on-account, return notes, ageing boundaries & exact ledger match', () => {
    expect(computeDueDateIso('2026-04-01', 30)).toBe('2026-05-01');
    expect(classifyAgeBucketIndex(0, [30, 60, 90])).toBe(0);
    expect(classifyAgeBucketIndex(30, [30, 60, 90])).toBe(0);
    expect(classifyAgeBucketIndex(31, [30, 60, 90])).toBe(1);
    expect(classifyAgeBucketIndex(60, [30, 60, 90])).toBe(1);
    expect(classifyAgeBucketIndex(61, [30, 60, 90])).toBe(2);
    expect(classifyAgeBucketIndex(90, [30, 60, 90])).toBe(2);
    expect(classifyAgeBucketIndex(91, [30, 60, 90])).toBe(3);

    expect(buildAgeingBucketDefinitions([15, 45]).map((b) => b.label)).toEqual([
      '0-15',
      '16-45',
      '45+',
    ]);
    expect(() => normalizeAgeingBoundaries([30, 30])).toThrow();
    expect(() => normalizeAgeingBoundaries([0, 30])).toThrow();

    const vouchers: VoucherRecord[] = [
      // Bill 1 on 2026-04-01 (age 100d on 2026-07-10 -> 90+ bucket)
      {
        id: 'v1',
        voucherTypeId: 'vt_sls',
        voucherNumber: 'SLS-1',
        dateIso: '2026-04-01',
        financialYearId: 'fy_1',
        narration: 'Inv 1',
        status: 'posted',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
      // Bill 2 on 2026-05-15 (age 56d on 2026-07-10 -> 31-60 bucket)
      {
        id: 'v2',
        voucherTypeId: 'vt_sls',
        voucherNumber: 'SLS-2',
        dateIso: '2026-05-15',
        financialYearId: 'fy_1',
        narration: 'Inv 2',
        status: 'posted',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
      // Multi-bill + partial Receipt on 2026-06-01: settles Inv 1 completely (10,000) + partial Inv 2 (4,000 out of 10,000)
      {
        id: 'v3',
        voucherTypeId: 'vt_rct',
        voucherNumber: 'RCT-1',
        dateIso: '2026-06-01',
        financialYearId: 'fy_1',
        narration: 'Rec',
        status: 'posted',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
      // Credit note against Inv 2 (1,500) -> Inv 2 pending becomes 4,500 Dr
      {
        id: 'v4',
        voucherTypeId: 'vt_cn',
        voucherNumber: 'CN-1',
        dateIso: '2026-06-10',
        financialYearId: 'fy_1',
        narration: 'Return',
        status: 'posted',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
      // Advance + On Account on Debtor B (-5,000 Advance, -2,000 On Account -> -7,000 Cr net)
      {
        id: 'v5',
        voucherTypeId: 'vt_rct',
        voucherNumber: 'RCT-2',
        dateIso: '2026-07-01',
        financialYearId: 'fy_1',
        narration: 'Adv',
        status: 'posted',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
      // Cancelled voucher (must have 0 impact)
      {
        id: 'v6',
        voucherTypeId: 'vt_sls',
        voucherNumber: 'SLS-3',
        dateIso: '2026-07-02',
        financialYearId: 'fy_1',
        narration: 'Cancelled',
        status: 'cancelled',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
    ];

    const entries: VoucherEntryRecord[] = [
      {
        id: 'e1',
        voucherId: 'v1',
        ledgerId: debtorA.id,
        amountPaise: 1_000_000,
        side: 'Dr',
        sequence: 1,
      },
      {
        id: 'e2',
        voucherId: 'v1',
        ledgerId: salesAc.id,
        amountPaise: 1_000_000,
        side: 'Cr',
        sequence: 2,
      },
      {
        id: 'e3',
        voucherId: 'v2',
        ledgerId: debtorA.id,
        amountPaise: 1_000_000,
        side: 'Dr',
        sequence: 1,
      },
      {
        id: 'e4',
        voucherId: 'v2',
        ledgerId: salesAc.id,
        amountPaise: 1_000_000,
        side: 'Cr',
        sequence: 2,
      },
      {
        id: 'e5',
        voucherId: 'v3',
        ledgerId: bankAc.id,
        amountPaise: 1_400_000,
        side: 'Dr',
        sequence: 1,
      },
      {
        id: 'e6',
        voucherId: 'v3',
        ledgerId: debtorA.id,
        amountPaise: 1_400_000,
        side: 'Cr',
        sequence: 2,
      },
      {
        id: 'e7',
        voucherId: 'v4',
        ledgerId: salesAc.id,
        amountPaise: 150_000,
        side: 'Dr',
        sequence: 1,
      },
      {
        id: 'e8',
        voucherId: 'v4',
        ledgerId: debtorA.id,
        amountPaise: 150_000,
        side: 'Cr',
        sequence: 2,
      },
      {
        id: 'e9',
        voucherId: 'v5',
        ledgerId: bankAc.id,
        amountPaise: 700_000,
        side: 'Dr',
        sequence: 1,
      },
      {
        id: 'e10',
        voucherId: 'v5',
        ledgerId: debtorB.id,
        amountPaise: 700_000,
        side: 'Cr',
        sequence: 2,
      },
      {
        id: 'e11',
        voucherId: 'v6',
        ledgerId: debtorB.id,
        amountPaise: 999_900,
        side: 'Dr',
        sequence: 1,
      },
      {
        id: 'e12',
        voucherId: 'v6',
        ledgerId: salesAc.id,
        amountPaise: 999_900,
        side: 'Cr',
        sequence: 2,
      },
    ];

    const billRefs: BillRefRecord[] = [
      {
        id: 'b1',
        ledgerId: debtorA.id,
        voucherId: 'v1',
        refName: 'SLS-1',
        type: 'New Ref',
        amountPaise: 1_000_000,
        side: 'Dr',
        dueDateIso: '2026-05-01',
      },
      {
        id: 'b2',
        ledgerId: debtorA.id,
        voucherId: 'v2',
        refName: 'SLS-2',
        type: 'New Ref',
        amountPaise: 1_000_000,
        side: 'Dr',
        dueDateIso: '2026-06-14',
      },
      {
        id: 'b3',
        ledgerId: debtorA.id,
        voucherId: 'v3',
        refName: 'SLS-1',
        type: 'Agst Ref',
        amountPaise: 1_000_000,
        side: 'Cr',
      },
      {
        id: 'b4',
        ledgerId: debtorA.id,
        voucherId: 'v3',
        refName: 'SLS-2',
        type: 'Agst Ref',
        amountPaise: 400_000,
        side: 'Cr',
      },
      {
        id: 'b5',
        ledgerId: debtorA.id,
        voucherId: 'v4',
        refName: 'SLS-2',
        type: 'Agst Ref',
        amountPaise: 150_000,
        side: 'Cr',
      },
      {
        id: 'b6',
        ledgerId: debtorB.id,
        voucherId: 'v5',
        refName: 'ADV-1',
        type: 'Advance',
        amountPaise: 500_000,
        side: 'Cr',
      },
      {
        id: 'b7',
        ledgerId: debtorB.id,
        voucherId: 'v5',
        refName: 'On Account',
        type: 'On Account',
        amountPaise: 200_000,
        side: 'Cr',
      },
      {
        id: 'b8',
        ledgerId: debtorB.id,
        voucherId: 'v6',
        refName: 'SLS-3',
        type: 'New Ref',
        amountPaise: 999_900,
        side: 'Dr',
        dueDateIso: '2026-07-17',
      },
    ];

    const report = buildReceivablesPayablesReport({
      kind: 'receivables',
      groups,
      ledgers: allLedgers,
      vouchers,
      entries,
      billRefs,
      asOfDateIso: '2026-07-10',
      booksBeginIso: '2026-04-01',
    });

    // Debtor A = 450,000 Dr (+4,500); Debtor B = 700,000 Cr (-7,000) -> Net Debtors = 250,000 Cr (-2,500)
    expect(report.matchesLedgerTotal).toBe(true);
    expect(report.grandTotal.signedPaise).toBe(-250_000);
    expect(report.totalLedgerBalance.signedPaise).toBe(-250_000);

    const rowA = report.parties.find((p) => p.ledger.id === debtorA.id);
    expect(rowA?.bills).toHaveLength(1); // SLS-1 fully settled! Only SLS-2 remains
    expect(rowA?.bills[0]?.refName).toBe('SLS-2');
    expect(rowA?.bills[0]?.pendingPaise).toBe(450_000);
    expect(rowA?.bills[0]?.isOverdue).toBe(true); // due 2026-06-14 vs 2026-07-10 -> 26 days overdue
    expect(rowA?.bills[0]?.overdueDays).toBe(26);
    expect(rowA?.bills[0]?.bucketIndex).toBe(1); // age 56 days -> 31-60 bucket

    const rowB = report.parties.find((p) => p.ledger.id === debtorB.id);
    expect(rowB?.overduePaise).toBe(0); // Credit advance is never flagged overdue
    expect(rowB?.netOutstanding.amountPaise).toBe(700_000);
    expect(rowB?.netOutstanding.side).toBe('Cr');
  });
});

describe('Bank Reconciliation (BRS) & Auto-Match Engine', () => {
  it('explains book-vs-bank difference completely from unreconciled entries and suggests matches', () => {
    const bankWithOpening: LedgerRecord = {
      ...bankAc,
      openingBalancePaise: 1_000_000, // 10,000 Dr
      openingBalanceSide: 'Dr',
    };
    const ledgersWithBank = allLedgers.map((l) => (l.id === bankAc.id ? bankWithOpening : l));
    const ledgersById = new Map(ledgersWithBank.map((l) => [l.id, l]));

    const vouchers: VoucherRecord[] = [
      {
        id: 'bv1',
        voucherTypeId: 'vt_rct',
        voucherNumber: 'RCT/1',
        referenceNo: 'UTR-11',
        dateIso: '2026-04-05',
        financialYearId: 'fy_1',
        narration: 'Customer receipt',
        status: 'posted',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'bv2',
        voucherTypeId: 'vt_rct',
        voucherNumber: 'RCT/2',
        referenceNo: 'CHQ-22',
        dateIso: '2026-04-10',
        financialYearId: 'fy_1',
        narration: 'Cheque deposited',
        status: 'posted',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'bv3',
        voucherTypeId: 'vt_pmt',
        voucherNumber: 'PMT/1',
        referenceNo: 'CHQ-33',
        dateIso: '2026-04-12',
        financialYearId: 'fy_1',
        narration: 'Supplier cheque issued',
        status: 'posted',
        isDeleted: false,
        createdAt: '',
        updatedAt: '',
      },
    ];

    const entries: VoucherEntryRecord[] = [
      // Reconciled deposit on 2026-04-06 (+5,000 Dr)
      {
        id: 'be1',
        voucherId: 'bv1',
        ledgerId: bankAc.id,
        amountPaise: 500_000,
        side: 'Dr',
        sequence: 1,
        bankDateIso: '2026-04-06',
      },
      {
        id: 'be1o',
        voucherId: 'bv1',
        ledgerId: debtorA.id,
        amountPaise: 500_000,
        side: 'Cr',
        sequence: 2,
      },
      // Unreconciled deposit (+3,000 Dr; cleared AFTER cutoff 2026-04-20 so unreconciled as of 2026-04-15!)
      {
        id: 'be2',
        voucherId: 'bv2',
        ledgerId: bankAc.id,
        amountPaise: 300_000,
        side: 'Dr',
        sequence: 1,
        bankDateIso: '2026-04-20',
      },
      {
        id: 'be2o',
        voucherId: 'bv2',
        ledgerId: debtorB.id,
        amountPaise: 300_000,
        side: 'Cr',
        sequence: 2,
      },
      // Unreconciled payment (-2,000 Cr; no bank date yet)
      {
        id: 'be3',
        voucherId: 'bv3',
        ledgerId: creditorA.id,
        amountPaise: 200_000,
        side: 'Dr',
        sequence: 1,
      },
      {
        id: 'be3o',
        voucherId: 'bv3',
        ledgerId: bankAc.id,
        amountPaise: 200_000,
        side: 'Cr',
        sequence: 2,
      },
    ];

    const brs = buildBankReconciliationReport({
      ledger: bankWithOpening,
      groups,
      ledgersById,
      voucherTypes: vTypes,
      vouchers,
      entries,
      fromDateIso: '2026-04-01',
      toDateIso: '2026-04-15',
    });

    // Book = 10,000 + 5,000 + 3,000 - 2,000 = 16,000 Dr
    // Bank (as of Apr 15) = 10,000 + 5,000 = 15,000 Dr
    expect(brs.bookBalance.amountPaise).toBe(1_600_000);
    expect(brs.bankBalance.amountPaise).toBe(1_500_000);
    expect(brs.unreconciledDrPaise).toBe(300_000);
    expect(brs.unreconciledCrPaise).toBe(200_000);
    expect(brs.differenceSignedPaise).toBe(100_000);
    expect(brs.isDifferenceExplained).toBe(true);
    expect(brs.unreconciledEntries).toHaveLength(2);

    const suggestions = suggestBankMatches({
      unreconciledEntries: brs.unreconciledEntries,
      statementLines: [
        {
          id: 'st1',
          dateIso: '2026-04-13',
          description: 'NEFT CHQ-33 Bharat',
          referenceNo: 'CHQ-33',
          amountPaise: 200_000,
          bookSide: 'Cr',
        },
        {
          id: 'st2',
          dateIso: '2026-04-11',
          description: 'Cheque clearing',
          amountPaise: 300_000,
          bookSide: 'Dr',
        },
        {
          id: 'st3',
          dateIso: '2026-04-28',
          description: 'Too far out of window',
          amountPaise: 300_000,
          bookSide: 'Dr',
        },
      ],
      dateWindowDays: 5,
    });

    expect(suggestions).toHaveLength(2);
    expect(suggestions.find((s) => s.statementLineId === 'st1')?.voucherNumber).toBe('PMT/1');
    expect(suggestions.find((s) => s.statementLineId === 'st2')?.voucherNumber).toBe('RCT/2');
  });
});
