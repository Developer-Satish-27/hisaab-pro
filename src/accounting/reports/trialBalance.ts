import { addPaise, type Paise } from '../../core/money';
import { calculateOpeningBalanceDifference, type OpeningBalanceSummary } from '../ledgers';
import { buildGroupSummaryTree, resolvePeriodBalances } from './aggregate';
import type { GroupAmountSummary, ReportDataset, ReportPeriodInput } from './types';

export interface TrialBalanceReport {
  readonly fromDateIso: string;
  readonly toDateIso: string;
  readonly rows: readonly GroupAmountSummary[];
  readonly totalOpeningDrPaise: Paise;
  readonly totalOpeningCrPaise: Paise;
  readonly totalPeriodDrPaise: Paise;
  readonly totalPeriodCrPaise: Paise;
  readonly totalClosingDrPaise: Paise;
  readonly totalClosingCrPaise: Paise;
  readonly openingDifference: OpeningBalanceSummary;
  readonly isPeriodBalanced: boolean;
  readonly isClosingBalanced: boolean;
}

export function buildTrialBalance(
  dataset: ReportDataset,
  period: ReportPeriodInput
): TrialBalanceReport {
  const balancesByLedgerId = resolvePeriodBalances(dataset, period);
  const { roots } = buildGroupSummaryTree(dataset.groups, dataset.ledgers, balancesByLedgerId);
  const openingDifference = calculateOpeningBalanceDifference(dataset.ledgers);

  let totalOpeningDrPaise = 0;
  let totalOpeningCrPaise = 0;
  let totalPeriodDrPaise = 0;
  let totalPeriodCrPaise = 0;
  let totalClosingDrPaise = 0;
  let totalClosingCrPaise = 0;

  for (const ledger of dataset.ledgers) {
    if (ledger.isDeleted) continue;
    const bal = balancesByLedgerId.get(ledger.id);
    if (!bal) continue;

    if (bal.opening.signedPaise > 0) {
      totalOpeningDrPaise = addPaise(totalOpeningDrPaise, bal.opening.amountPaise);
    } else if (bal.opening.signedPaise < 0) {
      totalOpeningCrPaise = addPaise(totalOpeningCrPaise, bal.opening.amountPaise);
    }

    totalPeriodDrPaise = addPaise(totalPeriodDrPaise, bal.periodDrPaise);
    totalPeriodCrPaise = addPaise(totalPeriodCrPaise, bal.periodCrPaise);

    if (bal.closing.signedPaise > 0) {
      totalClosingDrPaise = addPaise(totalClosingDrPaise, bal.closing.amountPaise);
    } else if (bal.closing.signedPaise < 0) {
      totalClosingCrPaise = addPaise(totalClosingCrPaise, bal.closing.amountPaise);
    }
  }

  return {
    fromDateIso: period.fromDateIso,
    toDateIso: period.toDateIso,
    rows: roots,
    totalOpeningDrPaise,
    totalOpeningCrPaise,
    totalPeriodDrPaise,
    totalPeriodCrPaise,
    totalClosingDrPaise,
    totalClosingCrPaise,
    openingDifference,
    isPeriodBalanced: totalPeriodDrPaise === totalPeriodCrPaise,
    isClosingBalanced:
      totalPeriodDrPaise === totalPeriodCrPaise && totalClosingDrPaise === totalClosingCrPaise,
  };
}
