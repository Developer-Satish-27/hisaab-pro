import {
  computeStockLineAmountPaise,
  convertToBaseQtyMilli,
  toQtyMilli,
} from '../../accounting/stock/units';
import type { StockDirection, StockItemRecord, UnitRecord } from '../../accounting/types';
import type { StockLineDraft } from '../../accounting/vouchers';
import { toPaise, type Paise } from '../../core/money';

export interface StockLineUiRow {
  readonly key: string;
  readonly stockItemId: string;
  readonly godownId: string;
  readonly direction: StockDirection;
  readonly qtyText: string;
  readonly unitId: string;
  readonly rateText: string;
  readonly discountPctText: string;
}

export function compileStockLineDrafts(
  rows: readonly StockLineUiRow[],
  itemsById: ReadonlyMap<string, StockItemRecord>,
  unitsById: ReadonlyMap<string, UnitRecord>,
  defaultGodownId: string
): { drafts: StockLineDraft[]; totalOutPaise: Paise; totalInPaise: Paise } {
  const drafts: StockLineDraft[] = [];
  let totalOutPaise = 0;
  let totalInPaise = 0;

  for (const r of rows) {
    if (!r.stockItemId) continue;
    const item = itemsById.get(r.stockItemId);
    const chosenUnitId = r.unitId || item?.unitId || '';
    const unit = unitsById.get(chosenUnitId);

    let enteredQtyMilli = 0;
    try {
      if (r.qtyText.trim()) enteredQtyMilli = toQtyMilli(r.qtyText.trim());
    } catch {
      enteredQtyMilli = 0;
    }

    let ratePaise = 0;
    try {
      if (r.rateText.trim()) ratePaise = toPaise(r.rateText.trim());
    } catch {
      ratePaise = 0;
    }

    const discPct = r.discountPctText.trim() ? Number(r.discountPctText.trim()) : 0;
    const discountBps = Number.isFinite(discPct)
      ? Math.max(0, Math.min(10_000, Math.round(discPct * 100)))
      : 0;

    let baseQtyMilli = enteredQtyMilli;
    if (unit && enteredQtyMilli > 0) {
      try {
        baseQtyMilli = convertToBaseQtyMilli(enteredQtyMilli, unit.id, unitsById);
      } catch {
        baseQtyMilli = enteredQtyMilli;
      }
    }

    let amountPaise = 0;
    try {
      amountPaise = computeStockLineAmountPaise(enteredQtyMilli, ratePaise, discountBps);
    } catch {
      amountPaise = 0;
    }

    if (r.direction === 'out') {
      totalOutPaise += amountPaise;
    } else {
      totalInPaise += amountPaise;
    }

    drafts.push({
      stockItemId: r.stockItemId,
      godownId: r.godownId || defaultGodownId,
      direction: r.direction,
      enteredQtyMilli,
      enteredUnitId: chosenUnitId,
      baseQtyMilli,
      ratePaise,
      discountBps,
      amountPaise,
    });
  }

  return { drafts, totalOutPaise, totalInPaise };
}
