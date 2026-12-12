import type { IsoDate } from '../../core/dates';
import { addPaise, roundHalfUpRatio, subPaise, type Paise } from '../../core/money';
import { DEFAULT_GODOWN_ID } from '../defaultLedgers';
import type {
  StockItemRecord,
  StockLineRecord,
  StockValuationMethod,
  VoucherRecord,
  VoucherTypeCode,
  VoucherTypeRecord,
} from '../types';
import { QTY_SCALE } from './units';

export interface FifoLot {
  remainingQtyMilli: number;
  remainingValuePaise: Paise;
  ratePaisePerBase: Paise;
}

export interface ItemMovementEntry {
  readonly voucherId: string;
  readonly voucherNumber: string;
  readonly voucherTypeCode: VoucherTypeCode;
  readonly voucherTypeName: string;
  readonly dateIso: IsoDate;
  readonly godownId: string;
  readonly direction: 'in' | 'out';
  readonly enteredQtyMilli: number;
  readonly enteredUnitId: string;
  readonly baseQtyMilli: number;
  readonly txnAmountPaise: Paise;
  readonly costValuePaise: Paise;
  readonly runningQtyMilli: number;
  readonly runningValuePaise: Paise;
  readonly causedNegativeStock: boolean;
}

export interface ItemValuationSummary {
  readonly item: StockItemRecord;
  readonly methodUsed: StockValuationMethod;
  readonly openingQtyMilli: number;
  readonly openingValuePaise: Paise;
  readonly inwardQtyMilli: number;
  readonly inwardValuePaise: Paise;
  readonly outwardQtyMilli: number;
  /** Cost of goods sold / issued (valued per Weighted Avg or FIFO). */
  readonly outwardCostPaise: Paise;
  /** Invoice transaction value of outward lines (sales revenue net of discounts). */
  readonly outwardBillValuePaise: Paise;
  readonly closingQtyMilli: number;
  readonly closingValuePaise: Paise;
  readonly closingRatePaise: Paise;
  readonly closingGodownQtyMilli: ReadonlyMap<string, number>;
  readonly negativeStockDetected: boolean;
  readonly isLowStock: boolean;
  readonly periodMovements: readonly ItemMovementEntry[];
}

export interface EvaluateStockParams {
  readonly items: readonly StockItemRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly stockLines: readonly StockLineRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly defaultMethod?: StockValuationMethod;
}

interface MutableItemState {
  qtyMilli: number;
  valuePaise: Paise;
  lastKnownRatePaise: Paise;
  fifoLots: FifoLot[];
  godownQtys: Map<string, number>;
  openingCaptured: boolean;
  openingQtyMilli: number;
  openingValuePaise: Paise;
  inwardQtyMilli: number;
  inwardValuePaise: Paise;
  outwardQtyMilli: number;
  outwardCostPaise: Paise;
  outwardBillValuePaise: Paise;
  negativeStockDetected: boolean;
  periodMovements: ItemMovementEntry[];
}

function consumeFifoCost(state: MutableItemState, outQtyMilli: number): Paise {
  if (outQtyMilli <= 0) return 0;
  let need = outQtyMilli;
  let totalCost = 0;

  while (need > 0 && state.fifoLots.length > 0) {
    const head = state.fifoLots[0];
    if (!head) break;

    if (head.remainingQtyMilli <= need) {
      totalCost = addPaise(totalCost, head.remainingValuePaise);
      state.lastKnownRatePaise = head.ratePaisePerBase;
      need -= head.remainingQtyMilli;
      state.fifoLots.shift();
    } else {
      const partialCost = roundHalfUpRatio(head.remainingValuePaise, need, head.remainingQtyMilli);
      head.remainingQtyMilli -= need;
      head.remainingValuePaise = subPaise(head.remainingValuePaise, partialCost);
      state.lastKnownRatePaise = head.ratePaisePerBase;
      totalCost = addPaise(totalCost, partialCost);
      need = 0;
    }
  }

  state.qtyMilli -= outQtyMilli;
  state.valuePaise = Math.max(0, state.valuePaise - totalCost);
  if (state.qtyMilli <= 0) {
    state.valuePaise = 0;
  }
  return totalCost;
}

function consumeWeightedAvgCost(state: MutableItemState, outQtyMilli: number): Paise {
  if (outQtyMilli <= 0) return 0;
  if (state.qtyMilli <= 0 || state.valuePaise <= 0) {
    state.qtyMilli -= outQtyMilli;
    state.valuePaise = 0;
    return 0;
  }

  let cost: Paise;
  if (outQtyMilli >= state.qtyMilli) {
    cost = state.valuePaise;
    state.lastKnownRatePaise = roundHalfUpRatio(state.valuePaise, QTY_SCALE, state.qtyMilli);
    state.qtyMilli -= outQtyMilli;
    state.valuePaise = 0;
  } else {
    state.lastKnownRatePaise = roundHalfUpRatio(state.valuePaise, QTY_SCALE, state.qtyMilli);
    cost = roundHalfUpRatio(state.valuePaise, outQtyMilli, state.qtyMilli);
    state.qtyMilli -= outQtyMilli;
    state.valuePaise = Math.max(0, subPaise(state.valuePaise, cost));
  }
  return cost;
}

function pushFifoOrAvgInward(
  state: MutableItemState,
  method: StockValuationMethod,
  inQtyMilli: number,
  inValuePaise: Paise
): void {
  if (inQtyMilli <= 0) return;

  // Recover cleanly if prior transactions had pushed stock into negative territory
  if (state.qtyMilli < 0) {
    const prevDeficit = -state.qtyMilli;
    const netQtyAfter = inQtyMilli - prevDeficit;
    const rate = roundHalfUpRatio(inValuePaise, QTY_SCALE, inQtyMilli);
    state.lastKnownRatePaise = rate;
    state.qtyMilli += inQtyMilli;
    if (netQtyAfter <= 0) {
      state.valuePaise = 0;
      state.fifoLots = [];
      return;
    }
    const residualValue = roundHalfUpRatio(inValuePaise, netQtyAfter, inQtyMilli);
    state.valuePaise = residualValue;
    if (method === 'fifo') {
      state.fifoLots = [
        {
          remainingQtyMilli: netQtyAfter,
          remainingValuePaise: residualValue,
          ratePaisePerBase: rate,
        },
      ];
    }
    return;
  }

  state.qtyMilli += inQtyMilli;
  state.valuePaise = addPaise(state.valuePaise, inValuePaise);
  const rate = roundHalfUpRatio(inValuePaise, QTY_SCALE, inQtyMilli);
  state.lastKnownRatePaise = rate;

  if (method === 'fifo') {
    state.fifoLots.push({
      remainingQtyMilli: inQtyMilli,
      remainingValuePaise: inValuePaise,
      ratePaisePerBase: rate,
    });
  }
}

/**
 * Pure inventory valuation engine (Weighted Average & FIFO).
 * Derives stock quantities, COGS, and closing valuation exclusively from opening snapshots + posted vouchers.
 */
export function evaluateStockPortfolio(params: EvaluateStockParams): ItemValuationSummary[] {
  const {
    items,
    vouchers,
    voucherTypes,
    stockLines,
    fromDateIso,
    toDateIso,
    defaultMethod = 'weighted_average',
  } = params;

  const vTypeMap = new Map(voucherTypes.map((vt) => [vt.id, vt]));
  const effectiveVouchers = vouchers
    .filter((v) => !v.isDeleted && v.status === 'posted' && v.dateIso <= toDateIso)
    .sort((a, b) => {
      if (a.dateIso !== b.dateIso) return a.dateIso.localeCompare(b.dateIso);
      return a.createdAt.localeCompare(b.createdAt);
    });
  const voucherMap = new Map(effectiveVouchers.map((v) => [v.id, v]));

  const linesByVoucher = new Map<string, StockLineRecord[]>();
  for (const line of stockLines) {
    if (!voucherMap.has(line.voucherId)) continue;
    const list = linesByVoucher.get(line.voucherId) ?? [];
    list.push(line);
    linesByVoucher.set(line.voucherId, list);
  }
  for (const list of linesByVoucher.values()) {
    list.sort((a, b) => a.sequence - b.sequence);
  }

  const activeItems = items
    .filter((i) => !i.isDeleted)
    .sort((a, b) => a.name.localeCompare(b.name));

  const stateByItem = new Map<string, MutableItemState>();
  const methodByItem = new Map<string, StockValuationMethod>();

  for (const item of activeItems) {
    const method = item.valuationMethod ?? defaultMethod;
    methodByItem.set(item.id, method);
    const openGodown = item.openingGodownId ?? DEFAULT_GODOWN_ID;
    const godowns = new Map<string, number>();
    if (item.openingQtyMilli !== 0) {
      godowns.set(openGodown, item.openingQtyMilli);
    }
    const initRate =
      item.openingQtyMilli > 0
        ? roundHalfUpRatio(item.openingValuePaise, QTY_SCALE, item.openingQtyMilli)
        : item.openingRatePaise;

    stateByItem.set(item.id, {
      qtyMilli: item.openingQtyMilli,
      valuePaise: item.openingValuePaise,
      lastKnownRatePaise: initRate,
      fifoLots:
        method === 'fifo' && item.openingQtyMilli > 0
          ? [
              {
                remainingQtyMilli: item.openingQtyMilli,
                remainingValuePaise: item.openingValuePaise,
                ratePaisePerBase: initRate,
              },
            ]
          : [],
      godownQtys: godowns,
      openingCaptured: false,
      openingQtyMilli: item.openingQtyMilli,
      openingValuePaise: item.openingValuePaise,
      inwardQtyMilli: 0,
      inwardValuePaise: 0,
      outwardQtyMilli: 0,
      outwardCostPaise: 0,
      outwardBillValuePaise: 0,
      negativeStockDetected: item.openingQtyMilli < 0,
      periodMovements: [],
    });
  }

  const captureOpeningIfNeeded = (state: MutableItemState, dateIso: IsoDate) => {
    if (!state.openingCaptured && dateIso >= fromDateIso) {
      state.openingCaptured = true;
      state.openingQtyMilli = state.qtyMilli;
      state.openingValuePaise = state.valuePaise;
    }
  };

  for (const voucher of effectiveVouchers) {
    const lines = linesByVoucher.get(voucher.id);
    if (!lines || lines.length === 0) continue;
    const vt = vTypeMap.get(voucher.voucherTypeId);
    if (!vt) continue;
    const inReportPeriod = voucher.dateIso >= fromDateIso;

    // Special handling for Stock Journal godown transfer:
    // Outward source lines release cost into a per-item transfer pool that inward destination lines absorb identically.
    const sjTransferPool = new Map<string, { qtyMilli: number; costPaise: Paise }>();

    const orderedLines =
      vt.code === 'STOCK_JOURNAL'
        ? [...lines].sort((a, b) =>
            a.direction === b.direction ? a.sequence - b.sequence : a.direction === 'out' ? -1 : 1
          )
        : lines;

    for (const line of orderedLines) {
      const state = stateByItem.get(line.stockItemId);
      const method = methodByItem.get(line.stockItemId);
      if (!state || !method) continue;

      captureOpeningIfNeeded(state, voucher.dateIso);

      let movementCost = 0;

      if (line.direction === 'out') {
        if (
          vt.code === 'DEBIT_NOTE' &&
          line.amountPaise > 0 &&
          line.baseQtyMilli < state.qtyMilli
        ) {
          // Purchase return removes its billed cost from inventory (capped cleanly)
          const capped = Math.min(state.valuePaise, line.amountPaise);
          if (method === 'fifo') {
            movementCost = consumeFifoCost(state, line.baseQtyMilli);
          } else {
            state.qtyMilli -= line.baseQtyMilli;
            state.valuePaise = Math.max(0, subPaise(state.valuePaise, capped));
            movementCost = capped;
          }
        } else {
          movementCost =
            method === 'fifo'
              ? consumeFifoCost(state, line.baseQtyMilli)
              : consumeWeightedAvgCost(state, line.baseQtyMilli);
        }

        if (vt.code === 'STOCK_JOURNAL') {
          const prev = sjTransferPool.get(line.stockItemId) ?? { qtyMilli: 0, costPaise: 0 };
          sjTransferPool.set(line.stockItemId, {
            qtyMilli: prev.qtyMilli + line.baseQtyMilli,
            costPaise: addPaise(prev.costPaise, movementCost),
          });
        }

        const prevGQty = state.godownQtys.get(line.godownId) ?? 0;
        const nextGQty = prevGQty - line.baseQtyMilli;
        state.godownQtys.set(line.godownId, nextGQty);

        const causedNeg = state.qtyMilli < 0 || nextGQty < 0;
        if (causedNeg) state.negativeStockDetected = true;

        if (inReportPeriod) {
          state.outwardQtyMilli += line.baseQtyMilli;
          state.outwardCostPaise = addPaise(state.outwardCostPaise, movementCost);
          state.outwardBillValuePaise = addPaise(state.outwardBillValuePaise, line.amountPaise);
          state.periodMovements.push({
            voucherId: voucher.id,
            voucherNumber: voucher.voucherNumber,
            voucherTypeCode: vt.code,
            voucherTypeName: vt.name,
            dateIso: voucher.dateIso,
            godownId: line.godownId,
            direction: 'out',
            enteredQtyMilli: line.enteredQtyMilli,
            enteredUnitId: line.enteredUnitId,
            baseQtyMilli: line.baseQtyMilli,
            txnAmountPaise: line.amountPaise,
            costValuePaise: movementCost,
            runningQtyMilli: state.qtyMilli,
            runningValuePaise: state.valuePaise,
            causedNegativeStock: causedNeg,
          });
        }
      } else {
        // Inward line: PURCHASE, CREDIT_NOTE (sales return), or STOCK_JOURNAL destination
        let inwardCost = line.amountPaise;
        if (vt.code === 'CREDIT_NOTE') {
          // Sales return restores goods at cost rate rather than customer selling price
          inwardCost = roundHalfUpRatio(line.baseQtyMilli, state.lastKnownRatePaise, QTY_SCALE);
        } else if (vt.code === 'STOCK_JOURNAL') {
          const pool = sjTransferPool.get(line.stockItemId);
          if (pool && pool.qtyMilli > 0) {
            inwardCost =
              line.baseQtyMilli >= pool.qtyMilli
                ? pool.costPaise
                : roundHalfUpRatio(pool.costPaise, line.baseQtyMilli, pool.qtyMilli);
            pool.qtyMilli = Math.max(0, pool.qtyMilli - line.baseQtyMilli);
            pool.costPaise = Math.max(0, subPaise(pool.costPaise, inwardCost));
          } else {
            inwardCost = line.amountPaise;
          }
        }

        pushFifoOrAvgInward(state, method, line.baseQtyMilli, inwardCost);
        movementCost = inwardCost;

        const prevGQty = state.godownQtys.get(line.godownId) ?? 0;
        const nextGQty = prevGQty + line.baseQtyMilli;
        state.godownQtys.set(line.godownId, nextGQty);

        if (inReportPeriod) {
          state.inwardQtyMilli += line.baseQtyMilli;
          state.inwardValuePaise = addPaise(state.inwardValuePaise, inwardCost);
          state.periodMovements.push({
            voucherId: voucher.id,
            voucherNumber: voucher.voucherNumber,
            voucherTypeCode: vt.code,
            voucherTypeName: vt.name,
            dateIso: voucher.dateIso,
            godownId: line.godownId,
            direction: 'in',
            enteredQtyMilli: line.enteredQtyMilli,
            enteredUnitId: line.enteredUnitId,
            baseQtyMilli: line.baseQtyMilli,
            txnAmountPaise: line.amountPaise,
            costValuePaise: inwardCost,
            runningQtyMilli: state.qtyMilli,
            runningValuePaise: state.valuePaise,
            causedNegativeStock: false,
          });
        }
      }
    }
  }

  return activeItems.map((item) => {
    const state = stateByItem.get(item.id);
    const methodUsed = methodByItem.get(item.id) ?? defaultMethod;
    if (!state) {
      return {
        item,
        methodUsed,
        openingQtyMilli: 0,
        openingValuePaise: 0,
        inwardQtyMilli: 0,
        inwardValuePaise: 0,
        outwardQtyMilli: 0,
        outwardCostPaise: 0,
        outwardBillValuePaise: 0,
        closingQtyMilli: 0,
        closingValuePaise: 0,
        closingRatePaise: 0,
        closingGodownQtyMilli: new Map(),
        negativeStockDetected: false,
        isLowStock: false,
        periodMovements: [],
      };
    }

    if (!state.openingCaptured) {
      state.openingQtyMilli = state.qtyMilli;
      state.openingValuePaise = state.valuePaise;
    }

    const closingRatePaise =
      state.qtyMilli > 0 ? roundHalfUpRatio(state.valuePaise, QTY_SCALE, state.qtyMilli) : 0;
    const isLowStock =
      item.reorderLevelMilli !== undefined && state.qtyMilli <= item.reorderLevelMilli;

    return {
      item,
      methodUsed,
      openingQtyMilli: state.openingQtyMilli,
      openingValuePaise: state.openingValuePaise,
      inwardQtyMilli: state.inwardQtyMilli,
      inwardValuePaise: state.inwardValuePaise,
      outwardQtyMilli: state.outwardQtyMilli,
      outwardCostPaise: state.outwardCostPaise,
      outwardBillValuePaise: state.outwardBillValuePaise,
      closingQtyMilli: state.qtyMilli,
      closingValuePaise: state.valuePaise,
      closingRatePaise,
      closingGodownQtyMilli: state.godownQtys,
      negativeStockDetected: state.negativeStockDetected,
      isLowStock,
      periodMovements: state.periodMovements,
    };
  });
}
