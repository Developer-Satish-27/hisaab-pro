import { addPaise, type Paise } from '../../core/money';
import { computeAllLedgerBalances } from '../balances';
import { DEFAULT_GROUP_IDS } from '../defaultGroups';
import { calculateOpeningBalanceDifference, type OpeningBalanceSummary } from '../ledgers';
import { buildGroupSummaryTree, computeNominalTotals } from './aggregate';
import { buildProfitAndLoss } from './profitAndLoss';
import { getClosingStock } from './stockHook';
import type { ReportDataset, ReportPeriodInput } from './types';

export interface BalanceSheetLine {
  readonly id: string;
  readonly label: string;
  readonly groupId?: string;
  readonly amountPaise: Paise;
  readonly kind: 'group' | 'profit_and_loss' | 'opening_diff';
}

export interface BalanceSheetReport {
  readonly fromDateIso: string;
  readonly toDateIso: string;
  readonly liabilities: readonly BalanceSheetLine[];
  readonly assets: readonly BalanceSheetLine[];
  readonly totalLiabilitiesPaise: Paise;
  readonly totalAssetsPaise: Paise;
  readonly accumulatedNetProfitPaise: Paise;
  readonly periodNetProfitPaise: Paise;
  readonly priorPeriodNetProfitPaise: Paise;
  readonly openingDifference: OpeningBalanceSummary;
  readonly isBalanced: boolean;
}

const LIABILITY_ORDER: readonly string[] = [
  DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
  DEFAULT_GROUP_IDS.LOANS_LIABILITY,
  DEFAULT_GROUP_IDS.CURRENT_LIABILITIES,
  DEFAULT_GROUP_IDS.SUSPENSE_AC,
  DEFAULT_GROUP_IDS.BRANCH_DIVISIONS,
];

const ASSET_ORDER: readonly string[] = [
  DEFAULT_GROUP_IDS.FIXED_ASSETS,
  DEFAULT_GROUP_IDS.INVESTMENTS,
  DEFAULT_GROUP_IDS.CURRENT_ASSETS,
  DEFAULT_GROUP_IDS.MISC_EXPENSES_ASSET,
];

/**
 * Pure Balance Sheet as of `period.toDateIso`.
 * Liabilities (Capital + Loans + Current Liabilities + Suspense + Net Profit) vs Assets.
 */
export function buildBalanceSheet(
  dataset: ReportDataset,
  period: ReportPeriodInput
): BalanceSheetReport {
  // Balance Sheet hamesha books beginning se `toDateIso` tak cumulative positions par banti hai
  const asOfBalances = computeAllLedgerBalances(
    dataset.ledgers,
    dataset.entries,
    dataset.vouchers,
    dataset.groups,
    { toDateIso: period.toDateIso }
  );

  const { byGroupId, roots } = buildGroupSummaryTree(dataset.groups, dataset.ledgers, asOfBalances);

  const ledgerStockInfo = getClosingStock({
    dateIso: period.toDateIso,
    groups: dataset.groups,
    ledgers: dataset.ledgers,
    balancesByLedgerId: asOfBalances,
  });

  const hasStockOverride =
    period.closingStockOverridePaise !== undefined ||
    period.openingStockOverridePaise !== undefined;
  const invOpening = period.openingStockOverridePaise ?? ledgerStockInfo.openingStockPaise;
  const invClosing = period.closingStockOverridePaise ?? ledgerStockInfo.closingStockPaise;
  const stockProfitDelta = hasStockOverride ? invClosing - invOpening : 0;
  const stockAssetDelta = hasStockOverride ? invClosing - ledgerStockInfo.closingStockPaise : 0;
  const extraOpeningStock = invOpening - ledgerStockInfo.openingStockPaise;

  // Accumulated P&L up to `toDateIso` (taaki single-month filter par bhi BS balance rahe)
  const cumulativeNominal = computeNominalTotals(
    dataset.ledgers,
    dataset.groups,
    asOfBalances,
    'cumulative',
    period.toDateIso
  );

  const accumulatedNetProfitPaise = addPaise(cumulativeNominal.netProfitPaise, stockProfitDelta);

  const periodPnl = buildProfitAndLoss(dataset, period);
  const priorPeriodNetProfitPaise = accumulatedNetProfitPaise - periodPnl.netProfitPaise;

  const liabilities: BalanceSheetLine[] = [];
  const assets: BalanceSheetLine[] = [];

  // Liabilities side ordered primary groups + any custom root liability groups
  const addedGroups = new Set<string>();
  for (const gid of LIABILITY_ORDER) {
    const node = byGroupId.get(gid);
    if (!node) continue;
    addedGroups.add(gid);
    // Liability nature normal Cr (-signed -> positive)
    liabilities.push({
      id: node.group.id,
      label: node.group.name,
      groupId: node.group.id,
      amountPaise: -node.closingSignedPaise,
      kind: 'group',
    });
  }

  for (const root of roots) {
    if (!addedGroups.has(root.group.id) && root.group.nature === 'Liability') {
      addedGroups.add(root.group.id);
      liabilities.push({
        id: root.group.id,
        label: root.group.name,
        groupId: root.group.id,
        amountPaise: -root.closingSignedPaise,
        kind: 'group',
      });
    }
  }

  // Net Profit / Loss Capital/Liabilities side par dikhate hain
  liabilities.push({
    id: 'bs_net_profit',
    label: 'Profit & Loss A/c',
    amountPaise: accumulatedNetProfitPaise,
    kind: 'profit_and_loss',
  });

  // Assets side ordered primary groups + any custom root asset groups
  for (const gid of ASSET_ORDER) {
    const node = byGroupId.get(gid);
    if (!node) continue;
    addedGroups.add(gid);
    let amt = node.closingSignedPaise;
    if (gid === DEFAULT_GROUP_IDS.CURRENT_ASSETS && stockAssetDelta !== 0) {
      amt = addPaise(amt, stockAssetDelta);
    }
    assets.push({
      id: node.group.id,
      label: node.group.name,
      groupId: node.group.id,
      amountPaise: amt,
      kind: 'group',
    });
  }

  for (const root of roots) {
    if (!addedGroups.has(root.group.id) && root.group.nature === 'Asset') {
      addedGroups.add(root.group.id);
      assets.push({
        id: root.group.id,
        label: root.group.name,
        groupId: root.group.id,
        amountPaise: root.closingSignedPaise,
        kind: 'group',
      });
    }
  }

  const ledgerOpeningDiff = calculateOpeningBalanceDifference(dataset.ledgers);
  const effDr = ledgerOpeningDiff.totalDrPaise + extraOpeningStock;
  const effCr = ledgerOpeningDiff.totalCrPaise;
  const diffMag = Math.abs(effDr - effCr);
  const openingDifference: OpeningBalanceSummary = {
    totalDrPaise: effDr,
    totalCrPaise: effCr,
    differencePaise: diffMag,
    differenceSide: effDr > effCr ? 'Cr' : effDr < effCr ? 'Dr' : null,
  };
  if (openingDifference.differencePaise > 0) {
    if (openingDifference.differenceSide === 'Cr') {
      liabilities.push({
        id: 'bs_opening_diff',
        label: 'Difference in Opening Balances',
        amountPaise: openingDifference.differencePaise,
        kind: 'opening_diff',
      });
    } else {
      assets.push({
        id: 'bs_opening_diff',
        label: 'Difference in Opening Balances',
        amountPaise: openingDifference.differencePaise,
        kind: 'opening_diff',
      });
    }
  }

  let totalLiabilitiesPaise = 0;
  for (const item of liabilities) {
    totalLiabilitiesPaise = addPaise(totalLiabilitiesPaise, item.amountPaise);
  }
  let totalAssetsPaise = 0;
  for (const item of assets) {
    totalAssetsPaise = addPaise(totalAssetsPaise, item.amountPaise);
  }

  return {
    fromDateIso: period.fromDateIso,
    toDateIso: period.toDateIso,
    liabilities,
    assets,
    totalLiabilitiesPaise,
    totalAssetsPaise,
    accumulatedNetProfitPaise,
    periodNetProfitPaise: periodPnl.netProfitPaise,
    priorPeriodNetProfitPaise,
    openingDifference,
    isBalanced: totalLiabilitiesPaise === totalAssetsPaise,
  };
}
