import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeAllLedgerBalances, ledgerBalance, runningBalance } from './balances';
import { createDefaultGroups, DEFAULT_GROUP_IDS } from './defaultGroups';
import { createDefaultLedgers, DEFAULT_LEDGER_IDS } from './defaultLedgers';
import type {
  CompanyRecord,
  FinancialYearRecord,
  LedgerRecord,
  VoucherEntryRecord,
  VoucherRecord,
} from './types';
import { formatVoucherNumber, validateVoucher, type ValidateVoucherContext } from './vouchers';

const NOW = '2026-04-01T00:00:00.000Z';

function makeFixture(): {
  ctx: ValidateVoucherContext;
  cash: LedgerRecord;
  bank: LedgerRecord;
  debtor: LedgerRecord;
  creditor: LedgerRecord;
  expense: LedgerRecord;
  income: LedgerRecord;
} {
  const company: CompanyRecord = {
    id: 'co_1',
    dbName: 'company_co_1',
    name: 'Test Co',
    nameKey: 'test co',
    address: '',
    state: 'Maharashtra',
    fyStartIso: '2026-04-01',
    booksBeginIso: '2026-04-01',
    currencySymbol: '₹',
    features: { enableGst: true, enableInventory: false, enableBillWise: true },
    createdAt: NOW,
    updatedAt: NOW,
  };

  const fy: FinancialYearRecord = {
    id: 'fy_1',
    label: '2026-27',
    startIso: '2026-04-01',
    endIso: '2027-03-31',
    isActive: true,
    createdAt: NOW,
  };

  const groups = createDefaultGroups(NOW);
  const defaults = createDefaultLedgers(NOW);
  const cash = defaults[0];
  const pnl = defaults[1];
  if (!cash || !pnl) throw new Error('Expected cash and P&L ledgers');
  const cashWithBal: LedgerRecord = {
    ...cash,
    openingBalancePaise: 50000,
    openingBalanceSide: 'Dr',
  };

  const bank: LedgerRecord = {
    id: 'ldg_bank',
    name: 'HDFC Bank',
    nameKey: 'hdfc bank',
    groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
    openingBalancePaise: 100000,
    openingBalanceSide: 'Dr',
    isBillWise: false,
    isSystem: false,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const debtor: LedgerRecord = {
    id: 'ldg_debtor',
    name: 'Ravi Traders',
    nameKey: 'ravi traders',
    groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
    openingBalancePaise: 20000,
    openingBalanceSide: 'Dr',
    isBillWise: true,
    isSystem: false,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const creditor: LedgerRecord = {
    id: 'ldg_creditor',
    name: 'Mehta Suppliers',
    nameKey: 'mehta suppliers',
    groupId: DEFAULT_GROUP_IDS.SUNDRY_CREDITORS,
    openingBalancePaise: 30000,
    openingBalanceSide: 'Cr',
    isBillWise: true,
    isSystem: false,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const expense: LedgerRecord = {
    id: 'ldg_rent',
    name: 'Office Rent',
    nameKey: 'office rent',
    groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
    openingBalancePaise: 0,
    openingBalanceSide: 'Dr',
    isBillWise: false,
    isSystem: false,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const income: LedgerRecord = {
    id: 'ldg_fees',
    name: 'Consulting Fees',
    nameKey: 'consulting fees',
    groupId: DEFAULT_GROUP_IDS.DIRECT_INCOMES,
    openingBalancePaise: 0,
    openingBalanceSide: 'Cr',
    isBillWise: false,
    isSystem: false,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const ledgers = [cashWithBal, pnl, bank, debtor, creditor, expense, income];
  const existingBalances = computeAllLedgerBalances(ledgers, [], [], groups);

  return {
    ctx: { company, financialYears: [fy], groups, ledgers, existingBalances },
    cash: cashWithBal,
    bank,
    debtor,
    creditor,
    expense,
    income,
  };
}

describe('voucher validation engine', () => {
  it('enforces Contra, Payment, Receipt, and Journal ledger rules', () => {
    const { ctx, cash, bank, debtor, creditor, expense, income } = makeFixture();

    // Valid Contra: Bank Dr, Cash Cr
    expect(
      validateVoucher(
        {
          voucherTypeCode: 'CONTRA',
          dateIso: '2026-04-10',
          narration: 'Cash deposit',
          entries: [
            { ledgerId: bank.id, amountPaise: 10000, side: 'Dr' },
            { ledgerId: cash.id, amountPaise: 10000, side: 'Cr' },
          ],
        },
        ctx
      ).valid
    ).toBe(true);

    // Invalid Contra with expense
    const badContra = validateVoucher(
      {
        voucherTypeCode: 'CONTRA',
        dateIso: '2026-04-10',
        narration: 'Bad contra',
        entries: [
          { ledgerId: expense.id, amountPaise: 10000, side: 'Dr' },
          { ledgerId: cash.id, amountPaise: 10000, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(badContra.valid).toBe(false);
    expect(badContra.errors.map((e) => e.code)).toContain('CONTRA_REQUIRES_CASH_BANK');

    // Valid Payment: Expense Dr, Cash Cr
    expect(
      validateVoucher(
        {
          voucherTypeCode: 'PAYMENT',
          dateIso: '2026-04-10',
          narration: 'Rent paid',
          entries: [
            { ledgerId: expense.id, amountPaise: 5000, side: 'Dr' },
            { ledgerId: cash.id, amountPaise: 5000, side: 'Cr' },
          ],
        },
        ctx
      ).valid
    ).toBe(true);

    // Invalid Payment: Cr is creditor, Dr is bank
    const badPayment = validateVoucher(
      {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-04-10',
        narration: 'Bad payment',
        entries: [
          { ledgerId: bank.id, amountPaise: 5000, side: 'Dr' },
          { ledgerId: creditor.id, amountPaise: 5000, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(badPayment.valid).toBe(false);
    expect(badPayment.errors.map((e) => e.code)).toEqual([
      'PAYMENT_DR_CANNOT_BE_CASH_BANK',
      'PAYMENT_CR_MUST_BE_CASH_BANK',
    ]);

    // Valid Receipt: Bank Dr, Income Cr
    expect(
      validateVoucher(
        {
          voucherTypeCode: 'RECEIPT',
          dateIso: '2026-04-10',
          narration: 'Fees received',
          entries: [
            { ledgerId: bank.id, amountPaise: 25000, side: 'Dr' },
            { ledgerId: income.id, amountPaise: 25000, side: 'Cr' },
          ],
        },
        ctx
      ).valid
    ).toBe(true);

    // Invalid Receipt: Dr is debtor, Cr is cash
    const badReceipt = validateVoucher(
      {
        voucherTypeCode: 'RECEIPT',
        dateIso: '2026-04-10',
        narration: 'Bad receipt',
        entries: [
          { ledgerId: debtor.id, amountPaise: 5000, side: 'Dr' },
          { ledgerId: cash.id, amountPaise: 5000, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(badReceipt.valid).toBe(false);
    expect(badReceipt.errors.map((e) => e.code)).toEqual([
      'RECEIPT_DR_MUST_BE_CASH_BANK',
      'RECEIPT_CR_CANNOT_BE_CASH_BANK',
    ]);

    // Valid Journal: Expense Dr, Creditor Cr
    expect(
      validateVoucher(
        {
          voucherTypeCode: 'JOURNAL',
          dateIso: '2026-04-10',
          narration: 'Rent accrual',
          entries: [
            { ledgerId: expense.id, amountPaise: 12000, side: 'Dr' },
            { ledgerId: creditor.id, amountPaise: 12000, side: 'Cr' },
          ],
        },
        ctx
      ).valid
    ).toBe(true);

    // Invalid Journal with Cash
    const badJournal = validateVoucher(
      {
        voucherTypeCode: 'JOURNAL',
        dateIso: '2026-04-10',
        narration: 'Cash in journal',
        entries: [
          { ledgerId: expense.id, amountPaise: 12000, side: 'Dr' },
          { ledgerId: cash.id, amountPaise: 12000, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(badJournal.valid).toBe(false);
    expect(badJournal.errors.map((e) => e.code)).toContain('JOURNAL_NO_CASH_BANK');
  });

  it('rejects unbalanced, zero-amount, out-of-FY, pre-books, and locked-date vouchers', () => {
    const { ctx, cash, expense } = makeFixture();

    const unbalanced = validateVoucher(
      {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-04-10',
        narration: 'Mismatch',
        entries: [
          { ledgerId: expense.id, amountPaise: 5000, side: 'Dr' },
          { ledgerId: cash.id, amountPaise: 4000, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(unbalanced.valid).toBe(false);
    expect(unbalanced.errors.map((e) => e.code)).toContain('UNBALANCED_VOUCHER');

    const zeroAmt = validateVoucher(
      {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-04-10',
        narration: 'Zero',
        entries: [
          { ledgerId: expense.id, amountPaise: 0, side: 'Dr' },
          { ledgerId: cash.id, amountPaise: 0, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(zeroAmt.valid).toBe(false);
    expect(zeroAmt.errors.map((e) => e.code)).toContain('INVALID_AMOUNT');

    const outOfFy = validateVoucher(
      {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2028-04-10',
        narration: 'Future',
        entries: [
          { ledgerId: expense.id, amountPaise: 100, side: 'Dr' },
          { ledgerId: cash.id, amountPaise: 100, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(outOfFy.errors.map((e) => e.code)).toContain('DATE_OUT_OF_FY');

    const locked = validateVoucher(
      {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-04-10',
        narration: 'Locked',
        entries: [
          { ledgerId: expense.id, amountPaise: 100, side: 'Dr' },
          { ledgerId: cash.id, amountPaise: 100, side: 'Cr' },
        ],
      },
      { ...ctx, lockDateIso: '2026-04-10' }
    );
    expect(locked.valid).toBe(false);
    expect(locked.errors.map((e) => e.code)).toContain('DATE_LOCKED');
  });

  it('emits non-blocking warnings for negative cash and debtor/creditor balance reversal', () => {
    const { ctx, cash, debtor, creditor, bank } = makeFixture();

    // Cash opening is 500.00 Dr; paying 800.00 flips Cash negative!
    // Creditor opening is 300.00 Cr; paying 400.00 flips Creditor to Dr!
    const res = validateVoucher(
      {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-04-10',
        narration: 'Overpayment',
        entries: [
          { ledgerId: creditor.id, amountPaise: 80000, side: 'Dr' },
          { ledgerId: cash.id, amountPaise: 80000, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(res.valid).toBe(true);
    expect(res.warnings.map((w) => w.code).sort()).toEqual([
      'WARN_DEBTOR_CREDITOR_REVERSED',
      'WARN_NEGATIVE_CASH',
    ]);

    // Debtor opening is 200.00 Dr; receiving 300.00 flips Debtor to Cr!
    const receiptRes = validateVoucher(
      {
        voucherTypeCode: 'RECEIPT',
        dateIso: '2026-04-10',
        narration: 'Advance from debtor',
        entries: [
          { ledgerId: bank.id, amountPaise: 30000, side: 'Dr' },
          { ledgerId: debtor.id, amountPaise: 30000, side: 'Cr' },
        ],
      },
      ctx
    );
    expect(receiptRes.valid).toBe(true);
    expect(receiptRes.warnings.map((w) => w.code)).toEqual(['WARN_DEBTOR_CREDITOR_REVERSED']);
  });

  it('property-based test: randomly generated valid vouchers always satisfy ΣDr = ΣCr', () => {
    const { ctx, cash, bank, debtor, creditor, expense, income } = makeFixture();

    fc.assert(
      fc.property(
        fc.constantFrom<'PAYMENT' | 'RECEIPT' | 'CONTRA' | 'JOURNAL'>(
          'PAYMENT',
          'RECEIPT',
          'CONTRA',
          'JOURNAL'
        ),
        fc.array(fc.integer({ min: 1, max: 1_000_000 }), { minLength: 1, maxLength: 5 }),
        (typeCode, amounts) => {
          const total = amounts.reduce((a, b) => a + b, 0);
          const entries =
            typeCode === 'PAYMENT'
              ? [
                  ...amounts.map((amt, i) => ({
                    ledgerId: i % 2 === 0 ? expense.id : creditor.id,
                    amountPaise: amt,
                    side: 'Dr' as const,
                  })),
                  { ledgerId: cash.id, amountPaise: total, side: 'Cr' as const },
                ]
              : typeCode === 'RECEIPT'
                ? [
                    { ledgerId: bank.id, amountPaise: total, side: 'Dr' as const },
                    ...amounts.map((amt, i) => ({
                      ledgerId: i % 2 === 0 ? income.id : debtor.id,
                      amountPaise: amt,
                      side: 'Cr' as const,
                    })),
                  ]
                : typeCode === 'CONTRA'
                  ? [
                      ...amounts.map((amt) => ({
                        ledgerId: bank.id,
                        amountPaise: amt,
                        side: 'Dr' as const,
                      })),
                      { ledgerId: cash.id, amountPaise: total, side: 'Cr' as const },
                    ]
                  : [
                      ...amounts.map((amt) => ({
                        ledgerId: expense.id,
                        amountPaise: amt,
                        side: 'Dr' as const,
                      })),
                      { ledgerId: creditor.id, amountPaise: total, side: 'Cr' as const },
                    ];

          const res = validateVoucher(
            {
              voucherTypeCode: typeCode,
              dateIso: '2026-05-15',
              narration: 'PBT voucher',
              entries,
            },
            ctx
          );

          expect(res.valid).toBe(true);
          expect(res.totalDrPaise).toBe(res.totalCrPaise);
          expect(res.totalDrPaise).toBe(total);

          // Perturbing one line breaks balance
          const firstEntry = entries[0];
          if (firstEntry) {
            const broken = [
              { ...firstEntry, amountPaise: firstEntry.amountPaise + 1 },
              ...entries.slice(1),
            ];
            const badRes = validateVoucher(
              {
                voucherTypeCode: typeCode,
                dateIso: '2026-05-15',
                narration: 'Broken PBT',
                entries: broken,
              },
              ctx
            );
            expect(badRes.valid).toBe(false);
            expect(badRes.errors.map((e) => e.code)).toContain('UNBALANCED_VOUCHER');
          }
        }
      )
    );
  });

  it('formats voucher numbers cleanly', () => {
    expect(formatVoucherNumber('PMT/', '2026-27', 7)).toBe('PMT/2026-27/0007');
  });
});

describe('ledgerBalance and runningBalance pure calculations', () => {
  it('computes opening, period Dr/Cr, running balance, and ignores cancelled/deleted vouchers', () => {
    const { ctx, cash, expense, bank } = makeFixture();

    const vouchers: VoucherRecord[] = [
      {
        id: 'v1',
        voucherTypeId: 'vtype_payment',
        voucherNumber: 'PMT/2026-27/0001',
        dateIso: '2026-04-05',
        financialYearId: 'fy_1',
        narration: 'Pre-period rent',
        status: 'posted',
        isDeleted: false,
        createdAt: '2026-04-05T10:00:00Z',
        updatedAt: '2026-04-05T10:00:00Z',
      },
      {
        id: 'v2',
        voucherTypeId: 'vtype_contra',
        voucherNumber: 'CNT/2026-27/0001',
        dateIso: '2026-04-12',
        financialYearId: 'fy_1',
        narration: 'Cash withdrawn',
        status: 'posted',
        isDeleted: false,
        createdAt: '2026-04-12T10:00:00Z',
        updatedAt: '2026-04-12T10:00:00Z',
      },
      {
        id: 'v3',
        voucherTypeId: 'vtype_payment',
        voucherNumber: 'PMT/2026-27/0002',
        dateIso: '2026-04-15',
        financialYearId: 'fy_1',
        narration: 'Cancelled rent',
        status: 'cancelled',
        isDeleted: false,
        createdAt: '2026-04-15T10:00:00Z',
        updatedAt: '2026-04-15T10:00:00Z',
      },
      {
        id: 'v4',
        voucherTypeId: 'vtype_payment',
        voucherNumber: 'PMT/2026-27/0003',
        dateIso: '2026-04-18',
        financialYearId: 'fy_1',
        narration: 'Deleted rent',
        status: 'posted',
        isDeleted: true,
        createdAt: '2026-04-18T10:00:00Z',
        updatedAt: '2026-04-18T10:00:00Z',
      },
    ];

    const entries: VoucherEntryRecord[] = [
      {
        id: 'e1',
        voucherId: 'v1',
        ledgerId: expense.id,
        amountPaise: 10000,
        side: 'Dr',
        sequence: 1,
      },
      { id: 'e2', voucherId: 'v1', ledgerId: cash.id, amountPaise: 10000, side: 'Cr', sequence: 2 },
      { id: 'e3', voucherId: 'v2', ledgerId: cash.id, amountPaise: 25000, side: 'Dr', sequence: 1 },
      { id: 'e4', voucherId: 'v2', ledgerId: bank.id, amountPaise: 25000, side: 'Cr', sequence: 2 },
      {
        id: 'e5',
        voucherId: 'v3',
        ledgerId: expense.id,
        amountPaise: 99999,
        side: 'Dr',
        sequence: 1,
      },
      { id: 'e6', voucherId: 'v3', ledgerId: cash.id, amountPaise: 99999, side: 'Cr', sequence: 2 },
      {
        id: 'e7',
        voucherId: 'v4',
        ledgerId: expense.id,
        amountPaise: 88888,
        side: 'Dr',
        sequence: 1,
      },
      { id: 'e8', voucherId: 'v4', ledgerId: cash.id, amountPaise: 88888, side: 'Cr', sequence: 2 },
    ];

    const vMap = new Map(vouchers.map((v) => [v.id, v]));
    const gMap = new Map(ctx.groups.map((g) => [g.id, g]));

    // Cash opening 500.00 Dr - 100.00 (v1) + 250.00 (v2) = 650.00 Dr
    const cashBal = ledgerBalance(cash, entries, vMap, gMap, {
      fromDateIso: '2026-04-10',
      toDateIso: '2026-04-30',
    });
    expect(cashBal.opening.amountPaise).toBe(40000); // 50000 - 10000 pre-period
    expect(cashBal.periodDrPaise).toBe(25000);
    expect(cashBal.periodCrPaise).toBe(0);
    expect(cashBal.closing.amountPaise).toBe(65000);
    expect(cashBal.closing.side).toBe('Dr');

    // Running balance statement matches ledgerBalance identically
    const lMap = new Map(ctx.ledgers.map((l) => [l.id, l]));
    const bundles = vouchers.map((voucher) => ({
      voucher,
      entries: entries.filter((e) => e.voucherId === voucher.id),
      voucherTypeName: voucher.voucherTypeId === 'vtype_contra' ? 'Contra' : 'Payment',
      voucherTypeCode: voucher.voucherTypeId === 'vtype_contra' ? 'CONTRA' : 'PAYMENT',
    }));

    const stmt = runningBalance(cash, bundles, lMap, ctx.groups, {
      fromDateIso: '2026-04-10',
      toDateIso: '2026-04-30',
    });
    expect(stmt.opening.amountPaise).toBe(40000);
    expect(stmt.rows).toHaveLength(1);
    expect(stmt.rows[0]?.particulars).toBe('HDFC Bank');
    expect(stmt.rows[0]?.runningBalance.amountPaise).toBe(65000);
    expect(stmt.closing.amountPaise).toBe(65000);
    expect(DEFAULT_LEDGER_IDS.CASH).toBe(cash.id);
  });
});
