import type { IsoDate } from '../../core/dates';
import { addPaise, type Paise } from '../../core/money';
import type { LedgerBalanceBreakdown } from '../balances';
import { DEFAULT_GROUP_IDS } from '../defaultGroups';
import { isGroupInSubtree } from '../groups';
import type { GroupRecord, LedgerRecord } from '../types';

export interface StockValuationResult {
  readonly dateIso: IsoDate;
  readonly openingStockPaise: Paise;
  readonly closingStockPaise: Paise;
  readonly hasDirectStockPosting: boolean;
  readonly stockLedgerCount: number;
}

/**
 * Closing stock hook (`getClosingStock(date)`).
 * Phase 3 me Stock-in-Hand ledgers ke closing balance se calculate hota hai;
 * Phase 6 me Inventory valuation engine se override ho sakega.
 */
export function getClosingStock(params: {
  readonly dateIso: IsoDate;
  readonly groups: readonly GroupRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly balancesByLedgerId: ReadonlyMap<string, LedgerBalanceBreakdown>;
  readonly openingOverridePaise?: Paise;
  readonly closingOverridePaise?: Paise;
}): StockValuationResult {
  let openingSum = 0;
  let closingSum = 0;
  let hasDirectStockPosting = false;
  let stockLedgerCount = 0;

  for (const ledger of params.ledgers) {
    if (ledger.isDeleted) continue;
    if (!isGroupInSubtree(ledger.groupId, [DEFAULT_GROUP_IDS.STOCK_IN_HAND], params.groups)) {
      continue;
    }
    stockLedgerCount += 1;
    const bal = params.balancesByLedgerId.get(ledger.id);
    if (!bal) continue;

    // Asset normal Dr hai (+signed)
    openingSum = addPaise(openingSum, bal.opening.signedPaise);
    closingSum = addPaise(closingSum, bal.closing.signedPaise);
    if (bal.periodDrPaise !== 0 || bal.periodCrPaise !== 0) {
      hasDirectStockPosting = true;
    }
  }

  return {
    dateIso: params.dateIso,
    openingStockPaise: params.openingOverridePaise ?? openingSum,
    closingStockPaise: params.closingOverridePaise ?? closingSum,
    hasDirectStockPosting,
    stockLedgerCount,
  };
}
