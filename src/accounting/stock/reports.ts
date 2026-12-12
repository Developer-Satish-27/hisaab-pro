import type { IsoDate } from '../../core/dates';
import { addPaise, roundHalfUpRatio, type Paise } from '../../core/money';
import type {
  GodownRecord,
  StockGroupRecord,
  StockItemRecord,
  StockLineRecord,
  StockValuationMethod,
  UnitRecord,
  VoucherRecord,
  VoucherTypeRecord,
} from '../types';
import { QTY_SCALE } from './units';
import {
  evaluateStockPortfolio,
  type ItemMovementEntry,
  type ItemValuationSummary,
} from './valuation';

export interface StockSummaryReport {
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly defaultMethod: StockValuationMethod;
  readonly items: readonly ItemValuationSummary[];
  readonly totalOpeningValuePaise: Paise;
  readonly totalInwardValuePaise: Paise;
  readonly totalOutwardCostPaise: Paise;
  readonly totalClosingValuePaise: Paise;
  readonly lowStockItems: readonly ItemValuationSummary[];
  readonly negativeStockItems: readonly ItemValuationSummary[];
}

export interface StockItemLedgerReport {
  readonly summary: ItemValuationSummary | null;
  readonly unit: UnitRecord | null;
  readonly movements: readonly ItemMovementEntry[];
}

export interface GodownItemBreakdown {
  readonly item: StockItemRecord;
  readonly qtyMilli: number;
  readonly estimatedValuePaise: Paise;
  readonly unitSymbol: string;
}

export interface GodownStockRow {
  readonly godown: GodownRecord;
  readonly items: readonly GodownItemBreakdown[];
  readonly totalEstimatedValuePaise: Paise;
}

export function buildStockSummaryReport(params: {
  readonly items: readonly StockItemRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly stockLines: readonly StockLineRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly defaultMethod?: StockValuationMethod;
}): StockSummaryReport {
  const method = params.defaultMethod ?? 'weighted_average';
  const summaries = evaluateStockPortfolio({
    items: params.items,
    vouchers: params.vouchers,
    voucherTypes: params.voucherTypes,
    stockLines: params.stockLines,
    fromDateIso: params.fromDateIso,
    toDateIso: params.toDateIso,
    defaultMethod: method,
  });

  let totalOpeningValuePaise = 0;
  let totalInwardValuePaise = 0;
  let totalOutwardCostPaise = 0;
  let totalClosingValuePaise = 0;

  for (const s of summaries) {
    totalOpeningValuePaise = addPaise(totalOpeningValuePaise, s.openingValuePaise);
    totalInwardValuePaise = addPaise(totalInwardValuePaise, s.inwardValuePaise);
    totalOutwardCostPaise = addPaise(totalOutwardCostPaise, s.outwardCostPaise);
    totalClosingValuePaise = addPaise(totalClosingValuePaise, s.closingValuePaise);
  }

  return {
    fromDateIso: params.fromDateIso,
    toDateIso: params.toDateIso,
    defaultMethod: method,
    items: summaries,
    totalOpeningValuePaise,
    totalInwardValuePaise,
    totalOutwardCostPaise,
    totalClosingValuePaise,
    lowStockItems: summaries.filter((s) => s.isLowStock),
    negativeStockItems: summaries.filter((s) => s.closingQtyMilli < 0 || s.negativeStockDetected),
  };
}

export function buildStockItemLedgerReport(params: {
  readonly stockItemId: string;
  readonly items: readonly StockItemRecord[];
  readonly units: readonly UnitRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly stockLines: readonly StockLineRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly defaultMethod?: StockValuationMethod;
}): StockItemLedgerReport {
  const report = buildStockSummaryReport(params);
  const summary = report.items.find((s) => s.item.id === params.stockItemId) ?? null;
  const unit = summary ? (params.units.find((u) => u.id === summary.item.unitId) ?? null) : null;
  return {
    summary,
    unit,
    movements: summary?.periodMovements ?? [],
  };
}

export function buildGodownStockReport(params: {
  readonly items: readonly StockItemRecord[];
  readonly units: readonly UnitRecord[];
  readonly godowns: readonly GodownRecord[];
  readonly stockGroups?: readonly StockGroupRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly stockLines: readonly StockLineRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly defaultMethod?: StockValuationMethod;
}): GodownStockRow[] {
  const summary = buildStockSummaryReport(params);
  const unitsById = new Map(params.units.map((u) => [u.id, u]));
  const activeGodowns = params.godowns
    .filter((g) => !g.isDeleted)
    .sort((a, b) => a.name.localeCompare(b.name));

  return activeGodowns.map((godown) => {
    const godownItems: GodownItemBreakdown[] = [];
    let totalVal = 0;

    for (const s of summary.items) {
      const qtyMilli = s.closingGodownQtyMilli.get(godown.id) ?? 0;
      if (qtyMilli === 0) continue;
      const estValue =
        qtyMilli > 0 && s.closingRatePaise > 0
          ? roundHalfUpRatio(qtyMilli, s.closingRatePaise, QTY_SCALE)
          : 0;
      totalVal = addPaise(totalVal, estValue);
      godownItems.push({
        item: s.item,
        qtyMilli,
        estimatedValuePaise: estValue,
        unitSymbol: unitsById.get(s.item.unitId)?.symbol ?? '',
      });
    }

    return {
      godown,
      items: godownItems,
      totalEstimatedValuePaise: totalVal,
    };
  });
}

/**
 * Integrates live inventory valuation directly with Phase 3 P&L / Balance Sheet `getClosingStock` overrides.
 */
export function computeInventoryStockOverrides(params: {
  readonly enableInventory: boolean;
  readonly items: readonly StockItemRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly stockLines: readonly StockLineRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly defaultMethod?: StockValuationMethod;
}): {
  readonly openingStockOverridePaise?: Paise;
  readonly closingStockOverridePaise?: Paise;
} {
  const activeItems = params.items.filter((i) => !i.isDeleted);
  if (!params.enableInventory || activeItems.length === 0) {
    return {};
  }

  const summary = buildStockSummaryReport({
    items: activeItems,
    vouchers: params.vouchers,
    voucherTypes: params.voucherTypes,
    stockLines: params.stockLines,
    fromDateIso: params.fromDateIso,
    toDateIso: params.toDateIso,
    defaultMethod: params.defaultMethod,
  });

  return {
    openingStockOverridePaise: summary.totalOpeningValuePaise,
    closingStockOverridePaise: summary.totalClosingValuePaise,
  };
}
