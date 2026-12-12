import { describe, expect, it } from 'vitest';
import { createDefaultGroups } from '../defaultGroups';
import {
  createDefaultGodown,
  createDefaultLedgers,
  createDefaultVoucherTypes,
  DEFAULT_GODOWN_ID,
} from '../defaultLedgers';
import { autoDetectColumnMapping, validateStockItemImportRows } from '../importEngine';
import { buildBalanceSheet } from '../reports/balanceSheet';
import { buildProfitAndLoss } from '../reports/profitAndLoss';
import type {
  GodownRecord,
  LedgerRecord,
  StockItemRecord,
  StockLineRecord,
  UnitRecord,
  VoucherEntryRecord,
  VoucherRecord,
  VoucherTypeCode,
} from '../types';
import {
  areUnitsCompatible,
  buildGodownStockReport,
  buildStockItemLedgerReport,
  buildStockSummaryReport,
  computeInventoryStockOverrides,
  computeStockLineAmountPaise,
  convertToBaseQtyMilli,
  fromQtyMilli,
  resolveUnitChain,
  toQtyMilli,
} from './index';

const NOW = '2026-04-01T00:00:00.000Z';

function makeUnit(
  partial: Partial<UnitRecord> & Pick<UnitRecord, 'id' | 'name' | 'symbol'>
): UnitRecord {
  return {
    nameKey: partial.name.toLowerCase(),
    isCompound: false,
    decimalPlaces: 2,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial,
  };
}

function makeItem(
  partial: Partial<StockItemRecord> & Pick<StockItemRecord, 'id' | 'name' | 'unitId'>
): StockItemRecord {
  return {
    nameKey: partial.name.toLowerCase(),
    stockGroupId: null,
    openingQtyMilli: 0,
    openingRatePaise: 0,
    openingValuePaise: 0,
    openingGodownId: DEFAULT_GODOWN_ID,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial,
  };
}

describe('Units, Conversions & Line Calculations', () => {
  it('parses/formats milli-units and resolves multi-level compound chains safely', () => {
    expect(toQtyMilli('12.5')).toBe(12_500);
    expect(toQtyMilli('1,234.5678')).toBe(1_234_568); // half-up on 4th decimal
    expect(fromQtyMilli(12_500, 2)).toBe('12.5');
    expect(fromQtyMilli(-3_000, 2)).toBe('-3');
    expect(() => toQtyMilli('-5')).toThrow();
    expect(toQtyMilli('-5', { allowNegative: true })).toBe(-5_000);

    const pcs = makeUnit({ id: 'u_pcs', name: 'Pieces', symbol: 'Pcs' });
    const box = makeUnit({
      id: 'u_box',
      name: 'Box',
      symbol: 'Box',
      isCompound: true,
      baseUnitId: 'u_pcs',
      conversionFactor: 12,
    });
    const carton = makeUnit({
      id: 'u_ctn',
      name: 'Carton',
      symbol: 'Ctn',
      isCompound: true,
      baseUnitId: 'u_box',
      conversionFactor: 10,
    });
    const kg = makeUnit({ id: 'u_kg', name: 'Kilogram', symbol: 'Kg' });

    const unitsById = new Map([pcs, box, carton, kg].map((u) => [u.id, u]));
    expect(resolveUnitChain('u_ctn', unitsById)).toEqual({
      baseUnitId: 'u_pcs',
      factorToBase: 120,
    });
    expect(areUnitsCompatible('u_ctn', 'u_pcs', unitsById)).toBe(true);
    expect(areUnitsCompatible('u_box', 'u_kg', unitsById)).toBe(false);
    expect(convertToBaseQtyMilli(2_500, 'u_box', unitsById)).toBe(30_000); // 2.5 boxes * 12 = 30 Pcs

    // Line calculation: 2 Box @ ₹120 = ₹240 less 10% disc = ₹216 = 21,600 paise
    expect(computeStockLineAmountPaise(2_000, 12_000, 1000)).toBe(21_600);
    expect(() => computeStockLineAmountPaise(1_000, 100, 12_000)).toThrow();
    expect(() => computeStockLineAmountPaise(-1, 100, 0)).toThrow();
    expect(() => toQtyMilli('')).toThrow();
    expect(() => toQtyMilli('abc')).toThrow();
    expect(() => toQtyMilli(1e16)).toThrow();
    const fracPack = makeUnit({
      id: 'u_half',
      name: 'Half',
      symbol: 'Hlf',
      isCompound: true,
      baseUnitId: 'u_pcs',
      conversionFactor: 0.5,
    });
    const extUnits = new Map([...unitsById.entries(), [fracPack.id, fracPack]]);
    expect(convertToBaseQtyMilli(4_000, 'u_half', extUnits)).toBe(2_000);
  });

  it('rejects circular, missing, and invalid compound unit chains', () => {
    const a = makeUnit({
      id: 'a',
      name: 'A',
      symbol: 'A',
      isCompound: true,
      baseUnitId: 'b',
      conversionFactor: 2,
    });
    const b = makeUnit({
      id: 'b',
      name: 'B',
      symbol: 'B',
      isCompound: true,
      baseUnitId: 'a',
      conversionFactor: 2,
    });
    const badFactor = makeUnit({
      id: 'c',
      name: 'C',
      symbol: 'C',
      isCompound: true,
      baseUnitId: 'a',
      conversionFactor: 0,
    });
    const unitsById = new Map([a, b, badFactor].map((u) => [u.id, u]));
    expect(() => resolveUnitChain('a', unitsById)).toThrow();
    expect(() => resolveUnitChain('missing', unitsById)).toThrow();
    expect(() => resolveUnitChain('c', unitsById)).toThrow();
  });
});

describe('Stock Valuation: Weighted Average vs FIFO, Returns, Transfers & Negative Stock', () => {
  const vtList = createDefaultVoucherTypes();
  const vtIdFor = (code: VoucherTypeCode) => {
    const match = vtList.find((t) => t.code === code);
    if (!match) throw new Error(`Missing voucher type ${code}`);
    return match.id;
  };

  const unitPcs = makeUnit({ id: 'u_pcs', name: 'Pieces', symbol: 'Pcs', decimalPlaces: 0 });
  const mainGodown = createDefaultGodown(NOW);
  const warehouseB: GodownRecord = {
    id: 'god_b',
    name: 'Warehouse B',
    nameKey: 'warehouse b',
    isDefault: false,
    isDeleted: false,
    createdAt: NOW,
    updatedAt: NOW,
  };

  function makeStockVouchers() {
    // Fixture:
    // Opening: 10 Pcs @ ₹100 = ₹1,000 (100,000 paise)
    // Apr 02 Purchase: 10 Pcs @ ₹150 = ₹1,500 (150,000 paise) -> Pool: 20 Pcs, ₹2,500 (Avg ₹125)
    // Apr 05 Sales: 12 Pcs @ ₹200 = ₹2,400 bill value
    //   -> Weighted Avg COGS = 12 * 125 = ₹1,500 -> Closing = 8 Pcs, ₹1,000
    //   -> FIFO COGS = (10 * 100) + (2 * 150) = ₹1,300 -> Closing = 8 Pcs @ ₹150 = ₹1,200
    const riceAvg = makeItem({
      id: 'item_rice_avg',
      name: 'Rice Avg',
      unitId: 'u_pcs',
      openingQtyMilli: 10_000,
      openingRatePaise: 10_000,
      openingValuePaise: 100_000,
      valuationMethod: 'weighted_average',
      reorderLevelMilli: 10_000,
    });
    const riceFifo = makeItem({
      ...riceAvg,
      id: 'item_rice_fifo',
      name: 'Rice FIFO',
      nameKey: 'rice fifo',
      valuationMethod: 'fifo',
    });

    const vouchers: VoucherRecord[] = [
      {
        id: 'v_pur',
        voucherTypeId: vtIdFor('PURCHASE'),
        financialYearId: 'fy1',
        voucherNumber: 'PUR/01',
        dateIso: '2026-04-02',
        narration: 'Purchase 10',
        status: 'posted',
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'v_sal',
        voucherTypeId: vtIdFor('SALES'),
        financialYearId: 'fy1',
        voucherNumber: 'SAL/01',
        dateIso: '2026-04-05',
        narration: 'Sell 12',
        status: 'posted',
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const stockLines: StockLineRecord[] = [
      {
        id: 'sl_p1',
        voucherId: 'v_pur',
        stockItemId: riceAvg.id,
        godownId: DEFAULT_GODOWN_ID,
        direction: 'in',
        enteredQtyMilli: 10_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 10_000,
        ratePaise: 15_000,
        discountBps: 0,
        amountPaise: 150_000,
        sequence: 0,
      },
      {
        id: 'sl_p2',
        voucherId: 'v_pur',
        stockItemId: riceFifo.id,
        godownId: DEFAULT_GODOWN_ID,
        direction: 'in',
        enteredQtyMilli: 10_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 10_000,
        ratePaise: 15_000,
        discountBps: 0,
        amountPaise: 150_000,
        sequence: 1,
      },
      {
        id: 'sl_s1',
        voucherId: 'v_sal',
        stockItemId: riceAvg.id,
        godownId: DEFAULT_GODOWN_ID,
        direction: 'out',
        enteredQtyMilli: 12_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 12_000,
        ratePaise: 20_000,
        discountBps: 0,
        amountPaise: 240_000,
        sequence: 0,
      },
      {
        id: 'sl_s2',
        voucherId: 'v_sal',
        stockItemId: riceFifo.id,
        godownId: DEFAULT_GODOWN_ID,
        direction: 'out',
        enteredQtyMilli: 12_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 12_000,
        ratePaise: 20_000,
        discountBps: 0,
        amountPaise: 240_000,
        sequence: 1,
      },
    ];

    return { items: [riceAvg, riceFifo], vouchers, stockLines };
  }

  it('matches hand-calculated Weighted Average and FIFO closing valuations exactly', () => {
    const { items, vouchers, stockLines } = makeStockVouchers();
    const report = buildStockSummaryReport({
      items,
      vouchers,
      voucherTypes: vtList,
      stockLines,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });

    const avg = report.items.find((i) => i.item.id === 'item_rice_avg');
    const fifo = report.items.find((i) => i.item.id === 'item_rice_fifo');
    if (!avg || !fifo) throw new Error('Expected valuation summaries');

    expect(avg.closingQtyMilli).toBe(8_000);
    expect(avg.outwardCostPaise).toBe(150_000); // ₹1,500
    expect(avg.closingValuePaise).toBe(100_000); // ₹1,000
    expect(avg.isLowStock).toBe(true); // 8 <= reorderLevel 10

    expect(fifo.closingQtyMilli).toBe(8_000);
    expect(fifo.outwardCostPaise).toBe(130_000); // ₹1,300
    expect(fifo.closingValuePaise).toBe(120_000); // ₹1,200

    expect(report.totalClosingValuePaise).toBe(220_000);
    expect(report.lowStockItems).toHaveLength(2);
  });

  it('handles Credit Note returns, Debit Note returns, and preserves value on Godown Stock Journal transfers', () => {
    const { items, vouchers, stockLines } = makeStockVouchers();
    const vCredit: VoucherRecord = {
      id: 'v_cn',
      voucherTypeId: vtIdFor('CREDIT_NOTE'),
      financialYearId: 'fy1',
      voucherNumber: 'CN/01',
      dateIso: '2026-04-06',
      narration: 'Sales return 2 Pcs',
      status: 'posted',
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const vJournal: VoucherRecord = {
      id: 'v_sj',
      voucherTypeId: vtIdFor('STOCK_JOURNAL'),
      financialYearId: 'fy1',
      voucherNumber: 'SJ/01',
      dateIso: '2026-04-07',
      narration: 'Transfer 4 Pcs to Warehouse B',
      status: 'posted',
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };

    const extraLines: StockLineRecord[] = [
      {
        id: 'sl_cn1',
        voucherId: 'v_cn',
        stockItemId: 'item_rice_avg',
        godownId: DEFAULT_GODOWN_ID,
        direction: 'in',
        enteredQtyMilli: 2_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 2_000,
        ratePaise: 20_000,
        discountBps: 0,
        amountPaise: 40_000,
        sequence: 0,
      },
      // Transfer 4 Pcs from Main Location -> Warehouse B
      {
        id: 'sl_sj_out',
        voucherId: 'v_sj',
        stockItemId: 'item_rice_avg',
        godownId: DEFAULT_GODOWN_ID,
        direction: 'out',
        enteredQtyMilli: 4_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 4_000,
        ratePaise: 12_500,
        discountBps: 0,
        amountPaise: 50_000,
        sequence: 0,
      },
      {
        id: 'sl_sj_in',
        voucherId: 'v_sj',
        stockItemId: 'item_rice_avg',
        godownId: warehouseB.id,
        direction: 'in',
        enteredQtyMilli: 4_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 4_000,
        ratePaise: 12_500,
        discountBps: 0,
        amountPaise: 50_000,
        sequence: 1,
      },
    ];

    const ledger = buildStockItemLedgerReport({
      stockItemId: 'item_rice_avg',
      items,
      units: [unitPcs],
      vouchers: [...vouchers, vCredit, vJournal],
      voucherTypes: vtList,
      stockLines: [...stockLines, ...extraLines],
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });

    // 8 + 2 return = 10 Pcs; value before SJ = ₹1,000 + (2 * 125 = ₹250) = ₹1,250 -> transfer preserves ₹1,250
    expect(ledger.summary?.closingQtyMilli).toBe(10_000);
    expect(ledger.summary?.closingValuePaise).toBe(125_000);
    expect(ledger.movements).toHaveLength(5);

    const vDebit: VoucherRecord = {
      id: 'v_dn',
      voucherTypeId: vtIdFor('DEBIT_NOTE'),
      financialYearId: 'fy1',
      voucherNumber: 'DN/01',
      dateIso: '2026-04-08',
      narration: 'Purchase return 2 Pcs',
      status: 'posted',
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const dnSummary = buildStockSummaryReport({
      items,
      vouchers: [...vouchers, vCredit, vJournal, vDebit],
      voucherTypes: vtList,
      stockLines: [
        ...stockLines,
        ...extraLines,
        {
          id: 'sl_dn1',
          voucherId: 'v_dn',
          stockItemId: 'item_rice_fifo',
          godownId: DEFAULT_GODOWN_ID,
          direction: 'out',
          enteredQtyMilli: 2_000,
          enteredUnitId: 'u_pcs',
          baseQtyMilli: 2_000,
          ratePaise: 15_000,
          discountBps: 0,
          amountPaise: 30_000,
          sequence: 0,
        },
        {
          id: 'sl_dn2',
          voucherId: 'v_dn',
          stockItemId: 'item_rice_avg',
          godownId: DEFAULT_GODOWN_ID,
          direction: 'out',
          enteredQtyMilli: 2_000,
          enteredUnitId: 'u_pcs',
          baseQtyMilli: 2_000,
          ratePaise: 12_500,
          discountBps: 0,
          amountPaise: 25_000,
          sequence: 1,
        },
      ],
      fromDateIso: '2026-04-06',
      toDateIso: '2027-03-31',
    });
    const dnFifo = dnSummary.items.find((i) => i.item.id === 'item_rice_fifo');
    const dnAvg = dnSummary.items.find((i) => i.item.id === 'item_rice_avg');
    expect(dnFifo?.closingQtyMilli).toBe(6_000);
    expect(dnFifo?.closingValuePaise).toBe(90_000);
    expect(dnAvg?.openingQtyMilli).toBe(8_000); // Captured after Apr 02 Purchase + Apr 05 Sale
    expect(dnAvg?.closingQtyMilli).toBe(8_000); // 8 + 2 return - 4 SJ out + 4 SJ in - 2 DN out = 8
    expect(dnAvg?.closingValuePaise).toBe(100_000);

    const firstItem = items[0];
    if (!firstItem) throw new Error('Expected first item');
    const godowns = buildGodownStockReport({
      items: [firstItem],
      units: [unitPcs],
      godowns: [mainGodown, warehouseB],
      vouchers: [...vouchers, vCredit, vJournal],
      voucherTypes: vtList,
      stockLines: [...stockLines, ...extraLines],
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });

    const gMain = godowns.find((g) => g.godown.id === DEFAULT_GODOWN_ID);
    const gWhB = godowns.find((g) => g.godown.id === warehouseB.id);
    if (!gMain || !gWhB) throw new Error('Expected both godowns');
    expect(gMain.items[0]?.qtyMilli).toBe(6_000); // 10 - 4 transferred
    expect(gWhB.items[0]?.qtyMilli).toBe(4_000); // +4 received
  });

  it('tracks negative stock without crashing and automates Closing Stock in P&L + Balance Sheet', () => {
    const groups = createDefaultGroups(NOW);
    const [cashDefault, pnlDefault] = createDefaultLedgers(NOW);
    if (!cashDefault || !pnlDefault) throw new Error('Expected default ledgers');
    const salesLedger: LedgerRecord = {
      id: 'led_sales',
      name: 'Sales A/c',
      nameKey: 'sales a/c',
      groupId: 'grp_sales_accounts',
      openingBalancePaise: 0,
      openingBalanceSide: 'Cr',
      isBillWise: false,
      isSystem: false,
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const purLedger: LedgerRecord = {
      id: 'led_pur',
      name: 'Purchase A/c',
      nameKey: 'purchase a/c',
      groupId: 'grp_purchase_accounts',
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
      isSystem: false,
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };

    const item = makeItem({
      id: 'item_oil',
      name: 'Cooking Oil',
      unitId: 'u_pcs',
      openingQtyMilli: 0,
      openingRatePaise: 0,
      openingValuePaise: 0,
    });

    // Purchase 100 @ ₹150 = ₹15,000; Sell 60 @ ₹300 = ₹18,000 -> Closing Stock = 40 * 150 = ₹6,000
    // Gross Profit MUST be 18,000 - 15,000 + 6,000 = ₹9,000!
    // Also test a negative-stock item temporarily
    const negItem = makeItem({
      id: 'item_neg',
      name: 'Neg Item',
      unitId: 'u_pcs',
      openingQtyMilli: 1_000,
      openingRatePaise: 10_000,
      openingValuePaise: 10_000,
    });

    const vouchers: VoucherRecord[] = [
      {
        id: 'vp',
        voucherTypeId: vtIdFor('PURCHASE'),
        financialYearId: 'fy1',
        voucherNumber: 'PUR/01',
        dateIso: '2026-04-02',
        narration: 'Buy oil',
        status: 'posted',
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'vs',
        voucherTypeId: vtIdFor('SALES'),
        financialYearId: 'fy1',
        voucherNumber: 'SAL/01',
        dateIso: '2026-04-05',
        narration: 'Sell oil',
        status: 'posted',
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const entries: VoucherEntryRecord[] = [
      {
        id: 'e1',
        voucherId: 'vp',
        ledgerId: purLedger.id,
        amountPaise: 1_500_000,
        side: 'Dr',
        sequence: 0,
      },
      {
        id: 'e2',
        voucherId: 'vp',
        ledgerId: cashDefault.id,
        amountPaise: 1_500_000,
        side: 'Cr',
        sequence: 1,
      },
      {
        id: 'e3',
        voucherId: 'vs',
        ledgerId: cashDefault.id,
        amountPaise: 1_800_000,
        side: 'Dr',
        sequence: 0,
      },
      {
        id: 'e4',
        voucherId: 'vs',
        ledgerId: salesLedger.id,
        amountPaise: 1_800_000,
        side: 'Cr',
        sequence: 1,
      },
    ];

    const stockLines: StockLineRecord[] = [
      {
        id: 'sl1',
        voucherId: 'vp',
        stockItemId: item.id,
        godownId: DEFAULT_GODOWN_ID,
        direction: 'in',
        enteredQtyMilli: 100_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 100_000,
        ratePaise: 15_000,
        discountBps: 0,
        amountPaise: 1_500_000,
        sequence: 0,
      },
      {
        id: 'sl2',
        voucherId: 'vs',
        stockItemId: item.id,
        godownId: DEFAULT_GODOWN_ID,
        direction: 'out',
        enteredQtyMilli: 60_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 60_000,
        ratePaise: 30_000,
        discountBps: 0,
        amountPaise: 1_800_000,
        sequence: 0,
      },
      {
        id: 'sl_neg',
        voucherId: 'vs',
        stockItemId: negItem.id,
        godownId: DEFAULT_GODOWN_ID,
        direction: 'out',
        enteredQtyMilli: 4_000,
        enteredUnitId: 'u_pcs',
        baseQtyMilli: 4_000,
        ratePaise: 10_000,
        discountBps: 0,
        amountPaise: 40_000,
        sequence: 1,
      },
    ];

    const negReport = buildStockSummaryReport({
      items: [negItem],
      vouchers,
      voucherTypes: vtList,
      stockLines,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });
    expect(negReport.negativeStockItems).toHaveLength(1);
    expect(negReport.items[0]?.closingQtyMilli).toBe(-3_000);
    expect(negReport.items[0]?.closingValuePaise).toBe(0);

    const overrides = computeInventoryStockOverrides({
      enableInventory: true,
      items: [item],
      vouchers,
      voucherTypes: vtList,
      stockLines,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
      defaultMethod: 'weighted_average',
    });

    expect(overrides).toEqual({
      openingStockOverridePaise: 0,
      closingStockOverridePaise: 600_000, // ₹6,000
    });

    const pnl = buildProfitAndLoss(
      {
        groups,
        ledgers: [cashDefault, pnlDefault, salesLedger, purLedger],
        vouchers,
        entries,
      },
      {
        fromDateIso: '2026-04-01',
        toDateIso: '2027-03-31',
        booksBeginIso: '2026-04-01',
        ...overrides,
      }
    );
    expect(pnl.closingStockPaise).toBe(600_000);
    expect(pnl.grossProfitPaise).toBe(900_000); // ₹9,000

    const bs = buildBalanceSheet(
      {
        groups,
        ledgers: [cashDefault, pnlDefault, salesLedger, purLedger],
        vouchers,
        entries,
      },
      {
        fromDateIso: '2026-04-01',
        toDateIso: '2027-03-31',
        booksBeginIso: '2026-04-01',
        ...overrides,
      }
    );
    expect(bs.isBalanced).toBe(true);
    expect(bs.totalLiabilitiesPaise).toBe(bs.totalAssetsPaise);
    expect(bs.totalAssetsPaise).toBe(900_000); // Cash ₹3,000 + Stock ₹6,000 = Net Profit ₹9,000
  });
});

describe('Stock Items Excel Import Validation', () => {
  it('validates bilingual headers, resolves compound units, and reports bad rows cleanly', () => {
    const pcs = makeUnit({ id: 'u_pcs', name: 'Pieces', symbol: 'Pcs' });
    const box = makeUnit({
      id: 'u_box',
      name: 'Box',
      symbol: 'Box',
      isCompound: true,
      baseUnitId: 'u_pcs',
      conversionFactor: 12,
    });
    const headers = ['आइटम का नाम', 'यूनिट', 'प्रारंभिक मात्रा', 'प्रारंभिक दर', 'GST %', 'मूल्यांकन विधि'];
    const mapping = autoDetectColumnMapping('stock_items', headers);

    const dryRun = validateStockItemImportRows({
      rows: [
        ['Soap Box Pack', 'Box', 5, 1200, '18%', 'FIFO'], // 5 * 12 = 60 Pcs, Value = 5 * 1200 = ₹6,000 (600,000 paise)
        ['Bad Unit Item', 'Litre', 10, 100, 5, 'FIFO'],
        ['Bad GST Item', 'Pcs', 2, 50, '150', 'Weighted Average'],
      ],
      mapping,
      units: [pcs, box],
      stockGroups: [],
      existingItems: [],
    });

    expect(dryRun.validItems).toHaveLength(1);
    expect(dryRun.validItems[0]?.openingQtyMilli).toBe(60_000);
    expect(dryRun.validItems[0]?.openingValuePaise).toBe(600_000);
    expect(dryRun.validItems[0]?.gstRateBps).toBe(1800);
    expect(dryRun.validItems[0]?.valuationMethod).toBe('fifo');
    expect(dryRun.errors).toHaveLength(2);
    expect(dryRun.errors.map((e) => e.code)).toEqual(['UNIT_NOT_FOUND', 'INVALID_GST_RATE']);
  });
});
