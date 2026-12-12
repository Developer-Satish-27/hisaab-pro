import {
  addDaysIso,
  buildFinancialYearFromStartDate,
  type FinancialYearRange,
  type IsoDate,
} from '../core/dates';
import { addPaise, type Paise } from '../core/money';
import { computeAllLedgerBalances, fromSignedPaise } from './balances';
import { DEFAULT_GROUP_IDS } from './defaultGroups';
import { DEFAULT_LEDGER_IDS } from './defaultLedgers';
import { isGroupInSubtree } from './groups';
import { buildProfitAndLoss } from './reports/profitAndLoss';
import { getClosingStock } from './reports/stockHook';
import { evaluateStockPortfolio } from './stock';
import {
  normalSideForNature,
  type FinancialYearRecord,
  type FyOpeningLedgerSnapshot,
  type FyOpeningStockSnapshot,
  type GroupRecord,
  type LedgerRecord,
  type StockItemRecord,
  type StockLineRecord,
  type StockValuationMethod,
  type VoucherEntryRecord,
  type VoucherRecord,
  type VoucherTypeRecord,
} from './types';

export interface YearEndComputationPreview {
  readonly oldFy: FinancialYearRecord;
  readonly nextFyRange: FinancialYearRange;
  readonly transferToLedgerId: string;
  readonly netProfitPaise: Paise;
  readonly stockIncluded: boolean;
  readonly closingStockPaise: Paise;
  readonly targetStockLedgerId?: string;
  readonly needsStockLedgerCreation: boolean;
  readonly carriedLedgerOpenings: readonly FyOpeningLedgerSnapshot[];
  readonly carriedStockOpenings: readonly FyOpeningStockSnapshot[];
  readonly totalOpeningDrPaise: Paise;
  readonly totalOpeningCrPaise: Paise;
  readonly isBalanced: boolean;
}

export function buildNextFinancialYearDates(oldFyEndIso: IsoDate): FinancialYearRange {
  const nextStart = addDaysIso(oldFyEndIso, 1);
  return buildFinancialYearFromStartDate(nextStart);
}

/**
 * Pure FY isolation helper: when viewing any FY (historical closed FY or post-Year-End new FY),
 * scopes ledgers, stock items, and vouchers so reports for that FY never bleed across FY closes.
 */
export function scopeDatasetToFinancialYear(params: {
  readonly targetFy?: FinancialYearRecord | null;
  readonly ledgers: readonly LedgerRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly stockItems?: readonly StockItemRecord[];
}): {
  readonly ledgers: LedgerRecord[];
  readonly vouchers: VoucherRecord[];
  readonly stockItems: StockItemRecord[];
} {
  const { targetFy, ledgers, vouchers, stockItems = [] } = params;
  if (!targetFy) {
    return {
      ledgers: [...ledgers],
      vouchers: [...vouchers],
      stockItems: [...stockItems],
    };
  }

  let scopedLedgers = [...ledgers];
  if (targetFy.carriedLedgerOpenings && targetFy.carriedLedgerOpenings.length > 0) {
    const map = new Map(targetFy.carriedLedgerOpenings.map((o) => [o.ledgerId, o]));
    scopedLedgers = ledgers.map((l) => {
      const snap = map.get(l.id);
      if (!snap) return l;
      return {
        ...l,
        openingBalancePaise: snap.openingBalancePaise,
        openingBalanceSide: snap.openingBalanceSide,
      };
    });
  }

  let scopedItems = [...stockItems];
  if (targetFy.carriedStockOpenings && targetFy.carriedStockOpenings.length > 0) {
    const stockMap = new Map(targetFy.carriedStockOpenings.map((s) => [s.stockItemId, s]));
    scopedItems = stockItems.map((item) => {
      const snap = stockMap.get(item.id);
      if (!snap) return item;
      return {
        ...item,
        openingQtyMilli: snap.openingQtyMilli,
        openingRatePaise: snap.openingRatePaise,
        openingValuePaise: snap.openingValuePaise,
      };
    });
  }

  // Only include vouchers from this FY onwards when carried openings are present,
  // and never bleed future FY vouchers into a historical FY report.
  const hasCarriedStart = Boolean(
    targetFy.carriedLedgerOpenings && targetFy.carriedLedgerOpenings.length > 0
  );
  const scopedVouchers = vouchers.filter((v) => {
    if (hasCarriedStart && v.dateIso < targetFy.startIso) return false;
    if (v.dateIso > targetFy.endIso) return false;
    return true;
  });

  return {
    ledgers: scopedLedgers,
    vouchers: scopedVouchers,
    stockItems: scopedItems,
  };
}

/**
 * Pure computation of Year-End closing carry-forward balances:
 * - Balance Sheet ledgers (Assets/Liabilities) keep FY closing balances
 * - P&L ledgers (Income/Expense) reset to 0
 * - Net Profit / (Loss) transfers to `transferToLedgerId` (default Profit & Loss A/c)
 * - Inventory Closing Stock transfers to Stock-in-Hand asset ledger + next FY stock item openings
 */
export function computeYearEndCarryForward(params: {
  readonly oldFy: FinancialYearRecord;
  readonly groups: readonly GroupRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly entries: readonly VoucherEntryRecord[];
  readonly stockItems?: readonly StockItemRecord[];
  readonly stockLines?: readonly StockLineRecord[];
  readonly defaultValuationMethod?: StockValuationMethod;
  readonly transferToLedgerId?: string;
}): YearEndComputationPreview {
  const {
    oldFy,
    groups,
    ledgers,
    voucherTypes,
    vouchers,
    entries,
    stockItems = [],
    stockLines = [],
    defaultValuationMethod = 'weighted_average',
    transferToLedgerId = DEFAULT_LEDGER_IDS.PROFIT_AND_LOSS,
  } = params;

  const scoped = scopeDatasetToFinancialYear({
    targetFy: oldFy,
    ledgers,
    vouchers,
    stockItems,
  });

  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const fyBalances = computeAllLedgerBalances(scoped.ledgers, entries, scoped.vouchers, groups, {
    fromDateIso: oldFy.startIso,
    toDateIso: oldFy.endIso,
  });

  const hasInventoryItems = scoped.stockItems.some((i) => !i.isDeleted);
  let invOpeningStockPaise: Paise | undefined;
  let invClosingStockPaise: Paise | undefined;
  const carriedStockOpenings: FyOpeningStockSnapshot[] = [];

  if (hasInventoryItems) {
    const invSummary = evaluateStockPortfolio({
      items: scoped.stockItems,
      vouchers: scoped.vouchers,
      voucherTypes,
      stockLines,
      fromDateIso: oldFy.startIso,
      toDateIso: oldFy.endIso,
      defaultMethod: defaultValuationMethod,
    });
    invOpeningStockPaise = invSummary.reduce((acc, s) => addPaise(acc, s.openingValuePaise), 0);
    invClosingStockPaise = invSummary.reduce((acc, s) => addPaise(acc, s.closingValuePaise), 0);
    for (const s of invSummary) {
      carriedStockOpenings.push({
        stockItemId: s.item.id,
        openingQtyMilli: s.closingQtyMilli,
        openingRatePaise: s.closingRatePaise,
        openingValuePaise: s.closingValuePaise,
      });
    }
  }

  const pnl = buildProfitAndLoss(
    {
      groups,
      ledgers: scoped.ledgers,
      vouchers: scoped.vouchers,
      entries,
      balancesByLedgerId: fyBalances,
    },
    {
      fromDateIso: oldFy.startIso,
      toDateIso: oldFy.endIso,
      booksBeginIso: oldFy.startIso,
      openingStockOverridePaise: invOpeningStockPaise,
      closingStockOverridePaise: invClosingStockPaise,
    }
  );

  const ledgerStockInfo = getClosingStock({
    dateIso: oldFy.endIso,
    groups,
    ledgers: scoped.ledgers,
    balancesByLedgerId: fyBalances,
  });

  const effectiveClosingStockPaise = invClosingStockPaise ?? ledgerStockInfo.closingStockPaise;
  const stockAssetDeltaPaise = hasInventoryItems
    ? (invClosingStockPaise ?? 0) - ledgerStockInfo.closingStockPaise
    : 0;

  const existingStockLedger = scoped.ledgers.find(
    (l) => !l.isDeleted && isGroupInSubtree(l.groupId, [DEFAULT_GROUP_IDS.STOCK_IN_HAND], groups)
  );
  const needsStockLedgerCreation =
    hasInventoryItems && !existingStockLedger && stockAssetDeltaPaise !== 0;

  const carriedLedgerOpenings: FyOpeningLedgerSnapshot[] = [];
  let totalOpeningDrPaise = 0;
  let totalOpeningCrPaise = 0;

  for (const ledger of scoped.ledgers) {
    if (ledger.isDeleted) continue;
    const group = groupsById.get(ledger.groupId);
    if (!group) continue;

    if (group.nature === 'Income' || group.nature === 'Expense') {
      carriedLedgerOpenings.push({
        ledgerId: ledger.id,
        openingBalancePaise: 0,
        openingBalanceSide: normalSideForNature(group.nature),
      });
      continue;
    }

    let signed = fyBalances.get(ledger.id)?.closing.signedPaise ?? 0;

    // Transfer Net Profit (+Cr = -signed) into selected Profit & Loss / Capital ledger
    if (ledger.id === transferToLedgerId) {
      signed -= pnl.netProfitPaise;
    }

    // Reconcile Inventory Closing Stock with Stock-in-Hand Asset ledger
    if (existingStockLedger && ledger.id === existingStockLedger.id && stockAssetDeltaPaise !== 0) {
      signed = addPaise(signed, stockAssetDeltaPaise);
    }

    const bal = fromSignedPaise(signed, normalSideForNature(group.nature));
    carriedLedgerOpenings.push({
      ledgerId: ledger.id,
      openingBalancePaise: bal.amountPaise,
      openingBalanceSide: bal.side,
    });

    if (bal.signedPaise > 0) {
      totalOpeningDrPaise = addPaise(totalOpeningDrPaise, bal.amountPaise);
    } else if (bal.signedPaise < 0) {
      totalOpeningCrPaise = addPaise(totalOpeningCrPaise, bal.amountPaise);
    }
  }

  if (needsStockLedgerCreation && stockAssetDeltaPaise !== 0) {
    if (stockAssetDeltaPaise > 0) {
      totalOpeningDrPaise = addPaise(totalOpeningDrPaise, stockAssetDeltaPaise);
    } else {
      totalOpeningCrPaise = addPaise(totalOpeningCrPaise, -stockAssetDeltaPaise);
    }
  }

  return {
    oldFy,
    nextFyRange: buildNextFinancialYearDates(oldFy.endIso),
    transferToLedgerId,
    netProfitPaise: pnl.netProfitPaise,
    stockIncluded: hasInventoryItems || pnl.stockIncludedInTrading,
    closingStockPaise: effectiveClosingStockPaise,
    targetStockLedgerId: existingStockLedger?.id,
    needsStockLedgerCreation,
    carriedLedgerOpenings,
    carriedStockOpenings,
    totalOpeningDrPaise,
    totalOpeningCrPaise,
    isBalanced: totalOpeningDrPaise === totalOpeningCrPaise,
  };
}
