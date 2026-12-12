import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createDefaultGroups, DEFAULT_GROUP_IDS } from '../defaultGroups';
import {
  createDefaultGodown,
  createDefaultLedgers,
  createDefaultVoucherTypes,
  DEFAULT_GODOWN_ID,
} from '../defaultLedgers';
import { computeInventoryStockOverrides } from '../stock';
import type {
  BalanceSide,
  LedgerRecord,
  StockItemRecord,
  StockLineRecord,
  VoucherEntryRecord,
  VoucherRecord,
} from '../types';
import {
  buildBalanceSheet,
  buildCashOrBankBook,
  buildGroupSummary,
  buildProfitAndLoss,
  buildTrialBalance,
  getClosingStock,
} from './index';

const NOW = '2026-04-01T00:00:00.000Z';

function makeLedger(
  id: string,
  name: string,
  groupId: string,
  openingBalancePaise = 0,
  openingBalanceSide: BalanceSide = 'Dr'
): LedgerRecord {
  return {
    id,
    name,
    nameKey: name.toLowerCase(),
    groupId,
    openingBalancePaise,
    openingBalanceSide,
    isBillWise: false,
    isSystem: false,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeVoucher(
  id: string,
  voucherTypeId: string,
  num: string,
  dateIso: string,
  lines: readonly { ledgerId: string; amountPaise: number; side: BalanceSide }[]
): { voucher: VoucherRecord; entries: VoucherEntryRecord[] } {
  return {
    voucher: {
      id,
      voucherTypeId,
      voucherNumber: num,
      dateIso,
      financialYearId: 'fy_1',
      narration: num,
      status: 'posted',
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    },
    entries: lines.map((line, i) => ({
      id: `${id}_e${String(i + 1)}`,
      voucherId: id,
      ledgerId: line.ledgerId,
      amountPaise: line.amountPaise,
      side: line.side,
      sequence: i + 1,
    })),
  };
}

describe('Financial Reports Golden & Edge-Case Tests', () => {
  it('matches hand-calculated golden numbers across TB, Trading/P&L, BS, Group Summary & Cash/Bank Books', () => {
    const groups = createDefaultGroups(NOW);
    const defaults = createDefaultLedgers(NOW);
    const voucherTypes = createDefaultVoucherTypes();
    const cashDefault = defaults[0];
    const pnlDefault = defaults[1];
    if (!cashDefault || !pnlDefault) throw new Error('Expected default ledgers');

    const cash: LedgerRecord = {
      ...cashDefault,
      openingBalancePaise: 12_000_000, // ₹ 1,20,000 Dr
      openingBalanceSide: 'Dr',
    };
    const capital = makeLedger(
      'ldg_cap',
      'Owner Capital',
      DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
      20_000_000,
      'Cr'
    );
    const furniture = makeLedger(
      'ldg_furn',
      'Furniture',
      DEFAULT_GROUP_IDS.FIXED_ASSETS,
      5_000_000,
      'Dr'
    );
    const stock = makeLedger(
      'ldg_stock',
      'Opening Inventory',
      DEFAULT_GROUP_IDS.STOCK_IN_HAND,
      3_000_000,
      'Dr'
    );
    const bank = makeLedger('ldg_bank', 'HDFC Bank', DEFAULT_GROUP_IDS.BANK_ACCOUNTS, 0, 'Dr');
    const purchase = makeLedger(
      'ldg_pur',
      'Local Purchases',
      DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
      0,
      'Dr'
    );
    const freight = makeLedger(
      'ldg_frt',
      'Freight Inward',
      DEFAULT_GROUP_IDS.DIRECT_EXPENSES,
      0,
      'Dr'
    );
    const sales = makeLedger('ldg_sls', 'Local Sales', DEFAULT_GROUP_IDS.SALES_ACCOUNTS, 0, 'Cr');
    const commission = makeLedger(
      'ldg_comm',
      'Commission Received',
      DEFAULT_GROUP_IDS.INDIRECT_INCOMES,
      0,
      'Cr'
    );
    const rent = makeLedger('ldg_rent', 'Shop Rent', DEFAULT_GROUP_IDS.INDIRECT_EXPENSES, 0, 'Dr');

    const ledgers = [
      cash,
      pnlDefault,
      capital,
      furniture,
      stock,
      bank,
      purchase,
      freight,
      sales,
      commission,
      rent,
    ];

    const bundles = [
      makeVoucher('v1', 'vtype_payment', 'PMT/01', '2026-04-05', [
        { ledgerId: purchase.id, amountPaise: 8_000_000, side: 'Dr' }, // ₹ 80,000
        { ledgerId: cash.id, amountPaise: 8_000_000, side: 'Cr' },
      ]),
      makeVoucher('v2', 'vtype_payment', 'PMT/02', '2026-04-06', [
        { ledgerId: freight.id, amountPaise: 1_000_000, side: 'Dr' }, // ₹ 10,000
        { ledgerId: cash.id, amountPaise: 1_000_000, side: 'Cr' },
      ]),
      makeVoucher('v3', 'vtype_receipt', 'RCT/01', '2026-04-10', [
        { ledgerId: bank.id, amountPaise: 14_000_000, side: 'Dr' }, // ₹ 1,40,000
        { ledgerId: sales.id, amountPaise: 14_000_000, side: 'Cr' },
      ]),
      makeVoucher('v4', 'vtype_receipt', 'RCT/02', '2026-04-12', [
        { ledgerId: bank.id, amountPaise: 500_000, side: 'Dr' }, // ₹ 5,000
        { ledgerId: commission.id, amountPaise: 500_000, side: 'Cr' },
      ]),
      makeVoucher('v5', 'vtype_payment', 'PMT/03', '2026-05-02', [
        { ledgerId: rent.id, amountPaise: 1_500_000, side: 'Dr' }, // ₹ 15,000
        { ledgerId: cash.id, amountPaise: 1_500_000, side: 'Cr' },
      ]),
    ];

    const dataset = {
      groups,
      ledgers,
      voucherTypes,
      vouchers: bundles.map((b) => b.voucher),
      entries: bundles.flatMap((b) => b.entries),
    };
    const period = {
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
      booksBeginIso: '2026-04-01',
    };

    // 1. Trial Balance
    const tb = buildTrialBalance(dataset, period);
    expect(tb.isPeriodBalanced).toBe(true);
    expect(tb.isClosingBalanced).toBe(true);
    expect(tb.totalOpeningDrPaise).toBe(20_000_000);
    expect(tb.totalOpeningCrPaise).toBe(20_000_000);
    expect(tb.totalPeriodDrPaise).toBe(25_000_000);
    expect(tb.totalPeriodCrPaise).toBe(25_000_000);
    expect(tb.totalClosingDrPaise).toBe(34_500_000);
    expect(tb.totalClosingCrPaise).toBe(34_500_000);

    // 2. Profit & Loss
    const pnl = buildProfitAndLoss(dataset, period);
    expect(pnl.stockIncludedInTrading).toBe(true);
    expect(pnl.openingStockPaise).toBe(3_000_000);
    expect(pnl.closingStockPaise).toBe(3_000_000);
    expect(pnl.grossProfitPaise).toBe(5_000_000); // ₹ 50,000
    expect(pnl.netProfitPaise).toBe(4_000_000); // ₹ 40,000

    // 3. Balance Sheet
    const bs = buildBalanceSheet(dataset, period);
    expect(bs.isBalanced).toBe(true);
    expect(bs.totalLiabilitiesPaise).toBe(24_000_000); // ₹ 2,40,000
    expect(bs.totalAssetsPaise).toBe(24_000_000);
    expect(bs.accumulatedNetProfitPaise).toBe(4_000_000);

    // 4. Closing stock override (Phase 6 hook: ₹ 30k -> ₹ 45k)
    const pnlWithStockOverride = buildProfitAndLoss(dataset, {
      ...period,
      closingStockOverridePaise: 4_500_000,
    });
    const bsWithStockOverride = buildBalanceSheet(dataset, {
      ...period,
      closingStockOverridePaise: 4_500_000,
    });
    expect(pnlWithStockOverride.grossProfitPaise).toBe(6_500_000);
    expect(pnlWithStockOverride.netProfitPaise).toBe(5_500_000);
    expect(bsWithStockOverride.isBalanced).toBe(true);
    expect(bsWithStockOverride.totalLiabilitiesPaise).toBe(25_500_000);
    expect(bsWithStockOverride.totalAssetsPaise).toBe(25_500_000);

    // 5. Single-month P&L (May 2026) + BS as of May 31 still balances!
    const mayPeriod = {
      fromDateIso: '2026-05-01',
      toDateIso: '2026-05-31',
      booksBeginIso: '2026-04-01',
    };
    const mayPnl = buildProfitAndLoss(dataset, mayPeriod);
    const mayBs = buildBalanceSheet(dataset, mayPeriod);
    expect(mayPnl.netProfitPaise).toBe(-1_500_000); // Only May rent ₹15,000
    expect(mayBs.isBalanced).toBe(true);
    expect(mayBs.accumulatedNetProfitPaise).toBe(4_000_000);

    // 6. Group Summary drill-down
    const gsCurrentAssets = buildGroupSummary(DEFAULT_GROUP_IDS.CURRENT_ASSETS, dataset, period);
    expect(gsCurrentAssets.closing.amountPaise).toBe(19_000_000); // Cash 15k + Bank 145k + Stock 30k = 190k
    expect(gsCurrentAssets.subGroups.length).toBeGreaterThanOrEqual(3);

    // 7. Cash Book & Bank Book
    const cashBook = buildCashOrBankBook('cash', dataset, period);
    expect(cashBook.totalClosing.amountPaise).toBe(1_500_000); // ₹ 15,000 Dr
    expect(cashBook.selectedStatement?.rows).toHaveLength(3);

    const bankBook = buildCashOrBankBook('bank', dataset, period);
    expect(bankBook.totalClosing.amountPaise).toBe(14_500_000); // ₹ 1,45,000 Dr
    expect(bankBook.selectedStatement?.rows).toHaveLength(2);
  });

  it('handles empty company, unbalanced opening balances, and net loss cleanly', () => {
    const groups = createDefaultGroups(NOW);
    const defaults = createDefaultLedgers(NOW);
    const period = {
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
      booksBeginIso: '2026-04-01',
    };

    // Empty company
    const emptyDataset = { groups, ledgers: defaults, vouchers: [], entries: [] };
    const emptyTb = buildTrialBalance(emptyDataset, period);
    const emptyPnl = buildProfitAndLoss(emptyDataset, period);
    const emptyBs = buildBalanceSheet(emptyDataset, period);
    expect(emptyTb.isClosingBalanced).toBe(true);
    expect(emptyTb.totalClosingDrPaise).toBe(0);
    expect(emptyPnl.netProfitPaise).toBe(0);
    expect(emptyBs.isBalanced).toBe(true);
    expect(emptyBs.totalAssetsPaise).toBe(0);

    // Unbalanced opening balances -> BS includes Difference in Opening Balances and balances
    const oddDebtor = makeLedger(
      'ldg_d',
      'Odd Debtor',
      DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      50_000,
      'Dr'
    );
    const oddTb = buildTrialBalance(
      { groups, ledgers: [...defaults, oddDebtor], vouchers: [], entries: [] },
      period
    );
    const oddBs = buildBalanceSheet(
      { groups, ledgers: [...defaults, oddDebtor], vouchers: [], entries: [] },
      period
    );
    expect(oddTb.openingDifference.differencePaise).toBe(50_000);
    expect(oddTb.isClosingBalanced).toBe(false);
    expect(oddBs.liabilities.some((l) => l.kind === 'opening_diff')).toBe(true);
    expect(oddBs.isBalanced).toBe(true);

    // Stock hook directly
    const stockRes = getClosingStock({
      dateIso: '2026-04-01',
      groups,
      ledgers: defaults,
      balancesByLedgerId: new Map(),
    });
    expect(stockRes.closingStockPaise).toBe(0);
  });

  it('property-based test: Trial Balance and Balance Sheet always balance for any valid balanced books', () => {
    const groups = createDefaultGroups(NOW);
    const defaults = createDefaultLedgers(NOW);
    const cashBase = defaults[0];
    const pnlBase = defaults[1];
    if (!cashBase || !pnlBase) throw new Error('Expected default ledgers');

    const period = {
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
      booksBeginIso: '2026-04-01',
    };

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.array(
          fc.record({
            kind: fc.constantFrom<'sale' | 'purchase' | 'expense' | 'income' | 'contra'>(
              'sale',
              'purchase',
              'expense',
              'income',
              'contra'
            ),
            amountPaise: fc.integer({ min: 1, max: 1_000_000 }),
            dateIdx: fc.integer({ min: 1, max: 28 }),
          }),
          { minLength: 0, maxLength: 20 }
        ),
        (openingCashPaise, txs) => {
          const cash: LedgerRecord = {
            ...cashBase,
            openingBalancePaise: openingCashPaise,
            openingBalanceSide: 'Dr',
          };
          const capital = makeLedger(
            'cap',
            'Capital',
            DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
            openingCashPaise,
            'Cr'
          );
          const bank = makeLedger('bank', 'Bank', DEFAULT_GROUP_IDS.BANK_ACCOUNTS, 0, 'Dr');
          const sales = makeLedger('sales', 'Sales', DEFAULT_GROUP_IDS.SALES_ACCOUNTS, 0, 'Cr');
          const purchase = makeLedger(
            'pur',
            'Purchase',
            DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
            0,
            'Dr'
          );
          const exp = makeLedger('exp', 'Expense', DEFAULT_GROUP_IDS.INDIRECT_EXPENSES, 0, 'Dr');
          const inc = makeLedger('inc', 'Income', DEFAULT_GROUP_IDS.INDIRECT_INCOMES, 0, 'Cr');

          const ledgers = [cash, pnlBase, capital, bank, sales, purchase, exp, inc];
          const vouchers: VoucherRecord[] = [];
          const entries: VoucherEntryRecord[] = [];

          txs.forEach((tx, idx) => {
            const dateIso = `2026-05-${String(tx.dateIdx).padStart(2, '0')}`;
            const pair =
              tx.kind === 'sale'
                ? [
                    { ledgerId: bank.id, amountPaise: tx.amountPaise, side: 'Dr' as const },
                    { ledgerId: sales.id, amountPaise: tx.amountPaise, side: 'Cr' as const },
                  ]
                : tx.kind === 'purchase'
                  ? [
                      { ledgerId: purchase.id, amountPaise: tx.amountPaise, side: 'Dr' as const },
                      { ledgerId: cash.id, amountPaise: tx.amountPaise, side: 'Cr' as const },
                    ]
                  : tx.kind === 'expense'
                    ? [
                        { ledgerId: exp.id, amountPaise: tx.amountPaise, side: 'Dr' as const },
                        { ledgerId: cash.id, amountPaise: tx.amountPaise, side: 'Cr' as const },
                      ]
                    : tx.kind === 'income'
                      ? [
                          { ledgerId: bank.id, amountPaise: tx.amountPaise, side: 'Dr' as const },
                          { ledgerId: inc.id, amountPaise: tx.amountPaise, side: 'Cr' as const },
                        ]
                      : [
                          { ledgerId: bank.id, amountPaise: tx.amountPaise, side: 'Dr' as const },
                          { ledgerId: cash.id, amountPaise: tx.amountPaise, side: 'Cr' as const },
                        ];
            const built = makeVoucher(
              `vp_${String(idx)}`,
              'vtype_journal',
              `V/${String(idx)}`,
              dateIso,
              pair
            );
            vouchers.push(built.voucher);
            entries.push(...built.entries);
          });

          const ds = { groups, ledgers, vouchers, entries };
          const tb = buildTrialBalance(ds, period);
          const bs = buildBalanceSheet(ds, period);

          expect(tb.isPeriodBalanced).toBe(true);
          expect(tb.isClosingBalanced).toBe(true);
          expect(tb.totalClosingDrPaise).toBe(tb.totalClosingCrPaise);
          expect(bs.isBalanced).toBe(true);
          expect(bs.totalLiabilitiesPaise).toBe(bs.totalAssetsPaise);
        }
      )
    );
  });

  it('automates Closing Stock from Phase 6 Inventory into P&L Gross Profit and balanced Balance Sheet', () => {
    const groups = createDefaultGroups(NOW);
    const [cashDefault, pnlDefault] = createDefaultLedgers(NOW);
    if (!cashDefault || !pnlDefault) throw new Error('Expected default ledgers');
    const sales = makeLedger('l_sal', 'Sales A/c', DEFAULT_GROUP_IDS.SALES_ACCOUNTS);
    const purchase = makeLedger('l_pur', 'Purchase A/c', DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS);
    const capital = makeLedger(
      'l_cap',
      'Capital',
      DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
      1_000_000,
      'Cr'
    );
    const voucherTypes = createDefaultVoucherTypes();
    const ledgers = [cashDefault, pnlDefault, sales, purchase, capital];

    const vPur = makeVoucher('vp', 'vtype_purchase', 'PUR/01', '2026-04-02', [
      { ledgerId: purchase.id, amountPaise: 500_000, side: 'Dr' },
      { ledgerId: cashDefault.id, amountPaise: 500_000, side: 'Cr' },
    ]);
    const vSal = makeVoucher('vs', 'vtype_sales', 'SAL/01', '2026-04-04', [
      { ledgerId: cashDefault.id, amountPaise: 480_000, side: 'Dr' },
      { ledgerId: sales.id, amountPaise: 480_000, side: 'Cr' },
    ]);

    createDefaultGodown(NOW);
    const rice: StockItemRecord = {
      id: 'item_rice',
      name: 'Rice',
      nameKey: 'rice',
      stockGroupId: null,
      unitId: 'u_pcs',
      openingQtyMilli: 0,
      openingRatePaise: 0,
      openingValuePaise: 0,
      openingGodownId: DEFAULT_GODOWN_ID,
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const stockLines: StockLineRecord[] = [
      {
        id: 'sl_in',
        voucherId: 'vp',
        stockItemId: 'item_rice',
        godownId: DEFAULT_GODOWN_ID,
        direction: 'in',
        enteredQtyMilli: 10_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 10_000,
        ratePaise: 50_000,
        discountBps: 0,
        amountPaise: 500_000,
        sequence: 0,
      },
      {
        id: 'sl_out',
        voucherId: 'vs',
        stockItemId: 'item_rice',
        godownId: DEFAULT_GODOWN_ID,
        direction: 'out',
        enteredQtyMilli: 6_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 6_000,
        ratePaise: 80_000,
        discountBps: 0,
        amountPaise: 480_000,
        sequence: 0,
      },
    ];

    const period = {
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
      booksBeginIso: '2026-04-01',
    };
    const overrides = computeInventoryStockOverrides({
      enableInventory: true,
      items: [rice],
      vouchers: [vPur.voucher, vSal.voucher],
      voucherTypes,
      stockLines,
      fromDateIso: period.fromDateIso,
      toDateIso: period.toDateIso,
      defaultMethod: 'weighted_average',
    });

    expect(overrides.closingStockOverridePaise).toBe(200_000);
    const ds = {
      groups,
      ledgers,
      vouchers: [vPur.voucher, vSal.voucher],
      entries: [...vPur.entries, ...vSal.entries],
    };
    const pnl = buildProfitAndLoss(ds, { ...period, ...overrides });
    const bs = buildBalanceSheet(ds, { ...period, ...overrides });
    expect(pnl.closingStockPaise).toBe(200_000);
    expect(pnl.grossProfitPaise).toBe(180_000);
    expect(bs.isBalanced).toBe(true);
    expect(bs.totalLiabilitiesPaise).toBe(bs.totalAssetsPaise);
  });
});
