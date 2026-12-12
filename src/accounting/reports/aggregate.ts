import type { IsoDate } from '../../core/dates';
import { addPaise, type Paise } from '../../core/money';
import { computeAllLedgerBalances, type LedgerBalanceBreakdown } from '../balances';
import { DEFAULT_GROUP_IDS } from '../defaultGroups';
import { isGroupInSubtree } from '../groups';
import type { GroupRecord, LedgerRecord } from '../types';
import type {
  GroupAmountSummary,
  LedgerReportRow,
  ReportDataset,
  ReportPeriodInput,
} from './types';

export function resolvePeriodBalances(
  dataset: ReportDataset,
  period: Pick<ReportPeriodInput, 'fromDateIso' | 'toDateIso'>
): ReadonlyMap<string, LedgerBalanceBreakdown> {
  if (dataset.balancesByLedgerId) {
    return dataset.balancesByLedgerId;
  }
  return computeAllLedgerBalances(
    dataset.ledgers,
    dataset.entries,
    dataset.vouchers,
    dataset.groups,
    {
      fromDateIso: period.fromDateIso,
      toDateIso: period.toDateIso,
    }
  );
}

/**
 * Builds rolled-up group summaries bottom-up in O(G + L) time.
 */
export function buildGroupSummaryTree(
  groups: readonly GroupRecord[],
  ledgers: readonly LedgerRecord[],
  balancesByLedgerId: ReadonlyMap<string, LedgerBalanceBreakdown>
): {
  readonly roots: GroupAmountSummary[];
  readonly byGroupId: Map<string, GroupAmountSummary>;
} {
  const activeGroups = groups.filter((g) => !g.isDeleted);
  const childrenMap = new Map<string | null, GroupRecord[]>();
  for (const g of activeGroups) {
    const list = childrenMap.get(g.parentId) ?? [];
    list.push(g);
    childrenMap.set(g.parentId, list);
  }
  for (const list of childrenMap.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }

  const ledgersByGroup = new Map<string, LedgerReportRow[]>();
  for (const l of ledgers) {
    if (l.isDeleted) continue;
    const bal = balancesByLedgerId.get(l.id);
    if (!bal) continue;
    const row: LedgerReportRow = {
      ledger: l,
      opening: bal.opening,
      periodDrPaise: bal.periodDrPaise,
      periodCrPaise: bal.periodCrPaise,
      closing: bal.closing,
    };
    const bucket = ledgersByGroup.get(l.groupId) ?? [];
    bucket.push(row);
    ledgersByGroup.set(l.groupId, bucket);
  }
  for (const bucket of ledgersByGroup.values()) {
    bucket.sort((a, b) => a.ledger.name.localeCompare(b.ledger.name));
  }

  const byGroupId = new Map<string, GroupAmountSummary>();

  const buildNode = (group: GroupRecord, visited: Set<string>): GroupAmountSummary => {
    if (visited.has(group.id)) {
      return {
        group,
        openingSignedPaise: 0,
        periodDrPaise: 0,
        periodCrPaise: 0,
        closingSignedPaise: 0,
        children: [],
        ledgers: [],
      };
    }
    const nextVisited = new Set(visited);
    nextVisited.add(group.id);

    const childGroups = childrenMap.get(group.id) ?? [];
    const childSummaries = childGroups.map((cg) => buildNode(cg, nextVisited));
    const directLedgers = ledgersByGroup.get(group.id) ?? [];

    let openingSignedPaise = 0;
    let periodDrPaise = 0;
    let periodCrPaise = 0;
    let closingSignedPaise = 0;

    for (const c of childSummaries) {
      openingSignedPaise = addPaise(openingSignedPaise, c.openingSignedPaise);
      periodDrPaise = addPaise(periodDrPaise, c.periodDrPaise);
      periodCrPaise = addPaise(periodCrPaise, c.periodCrPaise);
      closingSignedPaise = addPaise(closingSignedPaise, c.closingSignedPaise);
    }

    for (const row of directLedgers) {
      openingSignedPaise = addPaise(openingSignedPaise, row.opening.signedPaise);
      periodDrPaise = addPaise(periodDrPaise, row.periodDrPaise);
      periodCrPaise = addPaise(periodCrPaise, row.periodCrPaise);
      closingSignedPaise = addPaise(closingSignedPaise, row.closing.signedPaise);
    }

    const summary: GroupAmountSummary = {
      group,
      openingSignedPaise,
      periodDrPaise,
      periodCrPaise,
      closingSignedPaise,
      children: childSummaries,
      ledgers: directLedgers,
    };
    byGroupId.set(group.id, summary);
    return summary;
  };

  const rootGroups = childrenMap.get(null) ?? [];
  const roots = rootGroups.map((g) => buildNode(g, new Set()));

  return { roots, byGroupId };
}

export function filterPrimaryGroupIds(
  groups: readonly GroupRecord[],
  rootGroupId: string
): Set<string> {
  const result = new Set<string>();
  for (const g of groups) {
    if (!g.isDeleted && isGroupInSubtree(g.id, [rootGroupId], groups)) {
      result.add(g.id);
    }
  }
  return result;
}

export function isStockLedger(groupId: string, groups: readonly GroupRecord[]): boolean {
  return isGroupInSubtree(groupId, [DEFAULT_GROUP_IDS.STOCK_IN_HAND], groups);
}

export function computeNominalTotals(
  ledgers: readonly LedgerRecord[],
  groups: readonly GroupRecord[],
  balancesByLedgerId: ReadonlyMap<string, LedgerBalanceBreakdown>,
  mode: 'periodOnly' | 'cumulative',
  toDateIso?: IsoDate
): {
  readonly totalIncomePaise: Paise;
  readonly totalExpensePaise: Paise;
  readonly netProfitPaise: Paise;
  readonly asOfDateIso?: IsoDate;
} {
  const groupById = new Map(groups.filter((g) => !g.isDeleted).map((g) => [g.id, g]));
  let totalIncomePaise = 0;
  let totalExpensePaise = 0;

  for (const ledger of ledgers) {
    if (ledger.isDeleted) continue;
    const grp = groupById.get(ledger.groupId);
    if (!grp) continue;
    if (grp.nature !== 'Income' && grp.nature !== 'Expense') continue;

    const bal = balancesByLedgerId.get(ledger.id);
    if (!bal) continue;

    const signed =
      mode === 'periodOnly' ? bal.periodDrPaise - bal.periodCrPaise : bal.closing.signedPaise;

    if (grp.nature === 'Income') {
      // Income normal Cr hai (signed negative = positive income)
      totalIncomePaise = addPaise(totalIncomePaise, -signed);
    } else {
      // Expense normal Dr hai (signed positive = positive expense)
      totalExpensePaise = addPaise(totalExpensePaise, signed);
    }
  }

  return {
    totalIncomePaise,
    totalExpensePaise,
    netProfitPaise: totalIncomePaise - totalExpensePaise,
    asOfDateIso: toDateIso,
  };
}
