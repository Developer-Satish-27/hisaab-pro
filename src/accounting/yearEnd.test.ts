import { describe, expect, it } from 'vitest';
import { runningBalance } from './balances';
import { createDefaultGroups, DEFAULT_GROUP_IDS } from './defaultGroups';
import {
  DEFAULT_GODOWN_ID,
  DEFAULT_LEDGER_IDS,
  createDefaultLedgers,
  createDefaultVoucherTypes,
} from './defaultLedgers';
import { buildBalanceSheet } from './reports/balanceSheet';
import { buildProfitAndLoss } from './reports/profitAndLoss';
import { buildTrialBalance } from './reports/trialBalance';
import { evaluateStockPortfolio } from './stock';
import type {
  CompanyRecord,
  FinancialYearRecord,
  LedgerRecord,
  StockItemRecord,
  StockLineRecord,
  VoucherEntryRecord,
  VoucherRecord,
} from './types';
import { validateVoucher } from './vouchers';
import { computeYearEndCarryForward, scopeDatasetToFinancialYear } from './yearEnd';

describe('Phase 8 Year-End Carry-Forward Engine & Multi-FY Isolation', () => {
  const now = '2026-04-01T00:00:00.000Z';
  const groups = createDefaultGroups(now);
  const vTypes = createDefaultVoucherTypes();
  const baseLedgers = createDefaultLedgers(now);

  const company: CompanyRecord = {
    id: 'comp-ye',
    dbName: 'company_comp-ye',
    name: 'Saraswati Traders',
    nameKey: 'saraswatitraders',
    address: 'Surat',
    state: 'Gujarat',
    fyStartIso: '2026-04-01',
    booksBeginIso: '2026-04-01',
    currencySymbol: '₹',
    features: { enableGst: true, enableInventory: true, enableBillWise: true },
    createdAt: now,
    updatedAt: now,
  };

  const fy1: FinancialYearRecord = {
    id: 'fy-26-27',
    label: '2026-27',
    startIso: '2026-04-01',
    endIso: '2027-03-31',
    isActive: true,
    createdAt: now,
  };

  const capitalLedger: LedgerRecord = {
    id: 'l-cap',
    name: 'Proprietor Capital',
    nameKey: 'proprietorcapital',
    groupId: DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
    openingBalancePaise: 10_000_000, // ₹1,00,000 Cr
    openingBalanceSide: 'Cr',
    isBillWise: false,
    isSystem: false,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  };

  const ledgers: LedgerRecord[] = [
    ...baseLedgers.map((l) =>
      l.id === DEFAULT_LEDGER_IDS.CASH ? { ...l, openingBalancePaise: 10_000_000 } : l
    ),
    capitalLedger,
    {
      id: 'l-pur',
      name: 'Purchase A/c',
      nameKey: 'purchaseac',
      groupId: DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
      isSystem: false,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'l-sales',
      name: 'Sales A/c',
      nameKey: 'salesac',
      groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Cr',
      isBillWise: false,
      isSystem: false,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'l-rent',
      name: 'Shop Rent',
      nameKey: 'shoprent',
      groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
      isSystem: false,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const stockItem: StockItemRecord = {
    id: 'item-1',
    name: 'Cotton Fabric',
    nameKey: 'cottonfabric',
    stockGroupId: null,
    unitId: 'u-pcs',
    openingQtyMilli: 0,
    openingRatePaise: 0,
    openingValuePaise: 0,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  };

  // Vouchers in FY1:
  // 1) Cash Purchase: 200 Pcs @ ₹300 = ₹60,000
  // 2) Cash Sales: 150 Pcs @ ₹600 = ₹90,000 (Closing Stock = 50 Pcs @ ₹300 = ₹15,000)
  // 3) Cash Rent Payment: ₹10,000
  // Net Profit = 90,000 - 60,000 + 15,000 - 10,000 = ₹35,000!
  // Closing Cash = 1,00,000 - 60,000 + 90,000 - 10,000 = ₹1,20,000 Dr!
  const vouchers: VoucherRecord[] = [
    {
      id: 'v-pur',
      voucherTypeId: 'vtype_purchase',
      voucherNumber: 'PUR/2026-27/0001',
      dateIso: '2026-05-01',
      financialYearId: fy1.id,
      narration: 'Cash purchase',
      status: 'posted',
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'v-sales',
      voucherTypeId: 'vtype_sales',
      voucherNumber: 'SLS/2026-27/0001',
      dateIso: '2026-06-01',
      financialYearId: fy1.id,
      narration: 'Cash sales',
      status: 'posted',
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'v-rent',
      voucherTypeId: 'vtype_payment',
      voucherNumber: 'PMT/2026-27/0001',
      dateIso: '2026-07-01',
      financialYearId: fy1.id,
      narration: 'Rent paid',
      status: 'posted',
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const entries: VoucherEntryRecord[] = [
    {
      id: 'e1',
      voucherId: 'v-pur',
      ledgerId: 'l-pur',
      amountPaise: 6_000_000,
      side: 'Dr',
      sequence: 0,
    },
    {
      id: 'e2',
      voucherId: 'v-pur',
      ledgerId: DEFAULT_LEDGER_IDS.CASH,
      amountPaise: 6_000_000,
      side: 'Cr',
      sequence: 1,
    },
    {
      id: 'e3',
      voucherId: 'v-sales',
      ledgerId: DEFAULT_LEDGER_IDS.CASH,
      amountPaise: 9_000_000,
      side: 'Dr',
      sequence: 0,
    },
    {
      id: 'e4',
      voucherId: 'v-sales',
      ledgerId: 'l-sales',
      amountPaise: 9_000_000,
      side: 'Cr',
      sequence: 1,
    },
    {
      id: 'e5',
      voucherId: 'v-rent',
      ledgerId: 'l-rent',
      amountPaise: 1_000_000,
      side: 'Dr',
      sequence: 0,
    },
    {
      id: 'e6',
      voucherId: 'v-rent',
      ledgerId: DEFAULT_LEDGER_IDS.CASH,
      amountPaise: 1_000_000,
      side: 'Cr',
      sequence: 1,
    },
  ];

  const stockLines: StockLineRecord[] = [
    {
      id: 'sl-in',
      voucherId: 'v-pur',
      stockItemId: 'item-1',
      godownId: DEFAULT_GODOWN_ID,
      direction: 'in',
      enteredQtyMilli: 200_000,
      enteredUnitId: 'u-pcs',
      baseQtyMilli: 200_000,
      ratePaise: 30_000,
      discountBps: 0,
      amountPaise: 6_000_000,
      sequence: 0,
    },
    {
      id: 'sl-out',
      voucherId: 'v-sales',
      stockItemId: 'item-1',
      godownId: DEFAULT_GODOWN_ID,
      direction: 'out',
      enteredQtyMilli: 150_000,
      enteredUnitId: 'u-pcs',
      baseQtyMilli: 150_000,
      ratePaise: 60_000,
      discountBps: 0,
      amountPaise: 9_000_000,
      sequence: 0,
    },
  ];

  it('computes exact hand-calculated BS closings, P&L closure, Stock carry-forward, and balanced FY2 Trial Balance', () => {
    const preview = computeYearEndCarryForward({
      oldFy: fy1,
      groups,
      ledgers,
      voucherTypes: vTypes,
      vouchers,
      entries,
      stockItems: [stockItem],
      stockLines,
      transferToLedgerId: DEFAULT_LEDGER_IDS.PROFIT_AND_LOSS,
    });

    expect(preview.nextFyRange).toEqual({
      startIso: '2027-04-01',
      endIso: '2028-03-31',
      label: '2027-28',
    });
    expect(preview.netProfitPaise).toBe(3_500_000); // ₹35,000
    expect(preview.closingStockPaise).toBe(1_500_000); // ₹15,000
    expect(preview.needsStockLedgerCreation).toBe(true);
    expect(preview.isBalanced).toBe(true);
    // FY2 Openings: Cash ₹1,20,000 Dr + Stock-in-Hand ₹15,000 Dr = ₹1,35,000 Dr; Capital ₹1,00,000 Cr + P&L ₹35,000 Cr = ₹1,35,000 Cr
    expect(preview.totalOpeningDrPaise).toBe(13_500_000);
    expect(preview.totalOpeningCrPaise).toBe(13_500_000);

    // Simulate closing FY1 & starting FY2 with auto-created Stock-in-Hand ledger
    const stockLedger: LedgerRecord = {
      id: 'l-stock-hand',
      name: 'Stock-in-Hand',
      nameKey: 'stockinhand',
      groupId: DEFAULT_GROUP_IDS.STOCK_IN_HAND,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
      isSystem: false,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    };
    const fy2: FinancialYearRecord = {
      id: 'fy-27-28',
      label: preview.nextFyRange.label,
      startIso: preview.nextFyRange.startIso,
      endIso: preview.nextFyRange.endIso,
      isActive: true,
      carriedLedgerOpenings: [
        ...preview.carriedLedgerOpenings,
        { ledgerId: stockLedger.id, openingBalancePaise: 1_500_000, openingBalanceSide: 'Dr' },
      ],
      carriedStockOpenings: preview.carriedStockOpenings,
      createdAt: now,
    };

    const allLedgers = [...ledgers, stockLedger];
    const scopedFy2 = scopeDatasetToFinancialYear({
      targetFy: fy2,
      ledgers: allLedgers,
      vouchers,
      stockItems: [stockItem],
    });

    // All nominal ledgers start at 0 in FY2; FY1 vouchers excluded cleanly
    const purFy2 = scopedFy2.ledgers.find((l) => l.id === 'l-pur');
    expect(purFy2?.openingBalancePaise).toBe(0);
    expect(scopedFy2.vouchers).toHaveLength(0);
    expect(scopedFy2.stockItems[0]?.openingQtyMilli).toBe(50_000);
    expect(scopedFy2.stockItems[0]?.openingValuePaise).toBe(1_500_000);

    const tbFy2 = buildTrialBalance(
      { groups, ledgers: scopedFy2.ledgers, vouchers: scopedFy2.vouchers, entries },
      { fromDateIso: fy2.startIso, toDateIso: fy2.endIso, booksBeginIso: fy2.startIso }
    );
    expect(tbFy2.totalOpeningDrPaise).toBe(13_500_000);
    expect(tbFy2.totalOpeningCrPaise).toBe(13_500_000);
    expect(tbFy2.openingDifference.differencePaise).toBe(0);
    expect(tbFy2.isClosingBalanced).toBe(true);

    // Ledger Vouchers runningBalance on scoped FY2 matches carried openings (Cash = 1,20,000 Dr; Sales reset to 0)
    const scopedById = new Map(scopedFy2.ledgers.map((l) => [l.id, l]));
    const fy2CashLedger = scopedById.get(DEFAULT_LEDGER_IDS.CASH);
    const fy2SalesLedger = scopedById.get('l-sales');
    expect(fy2CashLedger).toBeDefined();
    expect(fy2SalesLedger).toBeDefined();
    if (fy2CashLedger && fy2SalesLedger) {
      const cashStmt = runningBalance(fy2CashLedger, [], scopedById, groups, {
        fromDateIso: fy2.startIso,
        toDateIso: fy2.endIso,
      });
      expect(cashStmt.opening.signedPaise).toBe(12_000_000);
      const salesStmt = runningBalance(fy2SalesLedger, [], scopedById, groups, {
        fromDateIso: fy2.startIso,
        toDateIso: fy2.endIso,
      });
      expect(salesStmt.opening.amountPaise).toBe(0);
    }

    // Balance Sheet on Day 1 of FY2 matches (Capital ₹1,00,000 + P&L ₹35,000 = Cash ₹1,20,000 + Stock ₹15,000)
    const invFy2 = evaluateStockPortfolio({
      items: scopedFy2.stockItems,
      vouchers: scopedFy2.vouchers,
      voucherTypes: vTypes,
      stockLines,
      fromDateIso: fy2.startIso,
      toDateIso: fy2.endIso,
    });
    const bsFy2 = buildBalanceSheet(
      { groups, ledgers: scopedFy2.ledgers, vouchers: scopedFy2.vouchers, entries },
      {
        fromDateIso: fy2.startIso,
        toDateIso: fy2.endIso,
        booksBeginIso: fy2.startIso,
        openingStockOverridePaise: invFy2[0]?.openingValuePaise,
        closingStockOverridePaise: invFy2[0]?.closingValuePaise,
      }
    );
    expect(bsFy2.totalAssetsPaise).toBe(13_500_000);
    expect(bsFy2.totalLiabilitiesPaise).toBe(13_500_000);
    expect(bsFy2.isBalanced).toBe(true);

    // Viewing Historical Closed FY1 reproduces original P&L (₹35,000) unaltered
    const closedFy1: FinancialYearRecord = { ...fy1, isActive: false, isClosed: true };
    const scopedFy1 = scopeDatasetToFinancialYear({
      targetFy: closedFy1,
      ledgers: allLedgers,
      vouchers,
      stockItems: [stockItem],
    });
    const pnlFy1 = buildProfitAndLoss(
      { groups, ledgers: scopedFy1.ledgers, vouchers: scopedFy1.vouchers, entries },
      {
        fromDateIso: fy1.startIso,
        toDateIso: fy1.endIso,
        booksBeginIso: company.booksBeginIso,
        openingStockOverridePaise: 0,
        closingStockOverridePaise: 1_500_000,
      }
    );
    expect(pnlFy1.netProfitPaise).toBe(3_500_000);

    // Creating a new voucher inside closed FY1 is rejected as DATE_LOCKED
    const lockedRes = validateVoucher(
      {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-08-01',
        narration: 'Late entry in closed FY',
        entries: [
          { ledgerId: 'l-rent', amountPaise: 1000, side: 'Dr' },
          { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 1000, side: 'Cr' },
        ],
      },
      {
        company,
        financialYears: [closedFy1, fy2],
        groups,
        ledgers: allLedgers,
      }
    );
    expect(lockedRes.valid).toBe(false);
    expect(lockedRes.errors.some((e) => e.code === 'DATE_LOCKED')).toBe(true);
  });
});
