import { addPaise, type Paise } from '../../core/money';
import type { GroupRecord } from '../types';
import { buildGroupSummaryTree, resolvePeriodBalances } from './aggregate';
import { getClosingStock } from './stockHook';
import type { GroupAmountSummary, ReportDataset, ReportPeriodInput } from './types';

export interface ProfitLossLine {
  readonly id: string;
  readonly label: string;
  readonly groupId?: string;
  readonly amountPaise: Paise;
}

export interface ProfitAndLossReport {
  readonly fromDateIso: string;
  readonly toDateIso: string;
  readonly openingStockPaise: Paise;
  readonly closingStockPaise: Paise;
  readonly stockIncludedInTrading: boolean;
  readonly tradingDebitLines: readonly ProfitLossLine[];
  readonly tradingCreditLines: readonly ProfitLossLine[];
  readonly grossProfitPaise: Paise; // >0 = Gross Profit, <0 = Gross Loss
  readonly indirectDebitLines: readonly ProfitLossLine[];
  readonly indirectCreditLines: readonly ProfitLossLine[];
  readonly netProfitPaise: Paise; // >0 = Net Profit, <0 = Net Loss
}

function getEffectivePeriodSigned(summary: GroupAmountSummary, includeOpening: boolean): Paise {
  return includeOpening
    ? summary.closingSignedPaise
    : summary.periodDrPaise - summary.periodCrPaise;
}

/**
 * Pure Trading + Profit & Loss calculation.
 * Trading Account -> Gross Profit; Indirect Income/Expense -> Net Profit.
 */
export function buildProfitAndLoss(
  dataset: ReportDataset,
  period: ReportPeriodInput
): ProfitAndLossReport {
  const balancesByLedgerId = resolvePeriodBalances(dataset, period);
  const { roots } = buildGroupSummaryTree(dataset.groups, dataset.ledgers, balancesByLedgerId);
  const includeOpening = !period.booksBeginIso || period.fromDateIso <= period.booksBeginIso;

  const stockInfo = getClosingStock({
    dateIso: period.toDateIso,
    groups: dataset.groups,
    ledgers: dataset.ledgers,
    balancesByLedgerId,
    openingOverridePaise: period.openingStockOverridePaise,
    closingOverridePaise: period.closingStockOverridePaise,
  });

  // Agar Stock-in-Hand ledger par direct voucher entry nahi hui (standard Tally mode),
  // ya explicit inventory override diya gaya ho, tab Trading me Opening/Closing stock dikhate hain.
  const stockIncludedInTrading =
    period.closingStockOverridePaise !== undefined ||
    (!stockInfo.hasDirectStockPosting &&
      (stockInfo.openingStockPaise !== 0 || stockInfo.closingStockPaise !== 0));

  const tradingDebitLines: ProfitLossLine[] = [];
  const tradingCreditLines: ProfitLossLine[] = [];
  const indirectDebitLines: ProfitLossLine[] = [];
  const indirectCreditLines: ProfitLossLine[] = [];

  const classifyRoot = (node: GroupAmountSummary, group: GroupRecord) => {
    if (group.nature !== 'Income' && group.nature !== 'Expense') return;

    const signed = getEffectivePeriodSigned(node, includeOpening);
    if (group.affectsGrossProfit) {
      if (group.nature === 'Expense') {
        tradingDebitLines.push({
          id: group.id,
          label: group.name,
          groupId: group.id,
          amountPaise: signed,
        });
      } else {
        tradingCreditLines.push({
          id: group.id,
          label: group.name,
          groupId: group.id,
          amountPaise: -signed,
        });
      }
      return;
    }

    if (group.nature === 'Expense') {
      indirectDebitLines.push({
        id: group.id,
        label: group.name,
        groupId: group.id,
        amountPaise: signed,
      });
    } else {
      indirectCreditLines.push({
        id: group.id,
        label: group.name,
        groupId: group.id,
        amountPaise: -signed,
      });
    }
  };

  for (const root of roots) {
    classifyRoot(root, root.group);
  }

  let tradingDrTotal = 0;
  for (const l of tradingDebitLines) {
    tradingDrTotal = addPaise(tradingDrTotal, l.amountPaise);
  }
  let tradingCrTotal = 0;
  for (const l of tradingCreditLines) {
    tradingCrTotal = addPaise(tradingCrTotal, l.amountPaise);
  }

  if (stockIncludedInTrading) {
    tradingDrTotal = addPaise(tradingDrTotal, stockInfo.openingStockPaise);
    tradingCrTotal = addPaise(tradingCrTotal, stockInfo.closingStockPaise);
  }

  const grossProfitPaise = tradingCrTotal - tradingDrTotal;

  let indirectDrTotal = 0;
  for (const l of indirectDebitLines) {
    indirectDrTotal = addPaise(indirectDrTotal, l.amountPaise);
  }
  let indirectCrTotal = 0;
  for (const l of indirectCreditLines) {
    indirectCrTotal = addPaise(indirectCrTotal, l.amountPaise);
  }

  const netProfitPaise = grossProfitPaise + indirectCrTotal - indirectDrTotal;

  return {
    fromDateIso: period.fromDateIso,
    toDateIso: period.toDateIso,
    openingStockPaise: stockIncludedInTrading ? stockInfo.openingStockPaise : 0,
    closingStockPaise: stockIncludedInTrading ? stockInfo.closingStockPaise : 0,
    stockIncludedInTrading,
    tradingDebitLines,
    tradingCreditLines,
    grossProfitPaise,
    indirectDebitLines,
    indirectCreditLines,
    netProfitPaise,
  };
}
