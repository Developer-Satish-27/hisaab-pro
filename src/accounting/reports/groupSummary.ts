import { NotFoundError } from '../../core/errors';
import type { Paise } from '../../core/money';
import { fromSignedPaise, type SignedBalance } from '../balances';
import { getGroupAncestors } from '../groups';
import { normalSideForNature, type GroupRecord } from '../types';
import { buildGroupSummaryTree, resolvePeriodBalances } from './aggregate';
import type {
  GroupAmountSummary,
  LedgerReportRow,
  ReportDataset,
  ReportPeriodInput,
} from './types';

export interface GroupSummaryReport {
  readonly group: GroupRecord;
  readonly ancestors: readonly GroupRecord[];
  readonly subGroups: readonly GroupAmountSummary[];
  readonly ledgers: readonly LedgerReportRow[];
  readonly opening: SignedBalance;
  readonly periodDrPaise: Paise;
  readonly periodCrPaise: Paise;
  readonly closing: SignedBalance;
}

export function buildGroupSummary(
  groupId: string,
  dataset: ReportDataset,
  period: ReportPeriodInput
): GroupSummaryReport {
  const balancesByLedgerId = resolvePeriodBalances(dataset, period);
  const { byGroupId } = buildGroupSummaryTree(dataset.groups, dataset.ledgers, balancesByLedgerId);
  const node = byGroupId.get(groupId);
  if (!node) {
    throw new NotFoundError('Group', groupId);
  }

  const zeroSide = normalSideForNature(node.group.nature);
  const ancestors = getGroupAncestors(groupId, dataset.groups).reverse();

  return {
    group: node.group,
    ancestors,
    subGroups: node.children,
    ledgers: node.ledgers,
    opening: fromSignedPaise(node.openingSignedPaise, zeroSide),
    periodDrPaise: node.periodDrPaise,
    periodCrPaise: node.periodCrPaise,
    closing: fromSignedPaise(node.closingSignedPaise, zeroSide),
  };
}
