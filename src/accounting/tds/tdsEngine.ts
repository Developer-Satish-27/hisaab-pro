import { compareIsoDates, isDateInRange, type IsoDate } from '../../core/dates';
import { addPaise, roundHalfUpRatio, subPaise, type Paise } from '../../core/money';
import { isValidPan } from '../../core/validation';
import type { LedgerBalanceBreakdown } from '../balances';
import type {
  LedgerRecord,
  TdsDeducteeCategory,
  TdsEntryRecord,
  TdsNatureRecord,
  VoucherRecord,
} from '../types';

export interface TdsComputationResult {
  readonly tdsNatureId: string;
  readonly section: string;
  readonly grossAmountPaise: Paise;
  readonly withoutPan: boolean;
  readonly thresholdCrossed: boolean;
  readonly appliedRateBps: number;
  readonly tdsAmountPaise: Paise;
  readonly netPayablePaise: Paise;
}

export function resolveEffectiveTdsNature(params: {
  readonly natureId: string;
  readonly voucherDateIso: IsoDate;
  readonly natures: readonly TdsNatureRecord[];
}): TdsNatureRecord | undefined {
  const { natureId, voucherDateIso, natures } = params;
  const direct = natures.find((n) => !n.isDeleted && n.id === natureId);
  if (!direct) return undefined;
  const matching = natures.filter(
    (n) =>
      !n.isDeleted &&
      n.section.toLowerCase() === direct.section.toLowerCase() &&
      n.nameKey === direct.nameKey &&
      compareIsoDates(n.effectiveFromIso, voucherDateIso) <= 0
  );
  if (matching.length === 0) {
    return compareIsoDates(direct.effectiveFromIso, voucherDateIso) <= 0 ? direct : undefined;
  }
  return [...matching].sort((a, b) => compareIsoDates(b.effectiveFromIso, a.effectiveFromIso))[0];
}

export function computePriorFyTdsBaseForParty(params: {
  readonly partyLedgerId: string;
  readonly tdsNatureSection: string;
  readonly fyStartIso: IsoDate;
  readonly fyEndIso: IsoDate;
  readonly existingEntries: readonly TdsEntryRecord[];
  readonly activeVouchers: readonly VoucherRecord[];
  readonly excludeVoucherId?: string;
}): Paise {
  const validVoucherIds = new Set(
    params.activeVouchers
      .filter(
        (v) =>
          !v.isDeleted &&
          v.status === 'posted' &&
          v.id !== params.excludeVoucherId &&
          isDateInRange(v.dateIso, params.fyStartIso, params.fyEndIso)
      )
      .map((v) => v.id)
  );
  let sum = 0;
  for (const entry of params.existingEntries) {
    if (!validVoucherIds.has(entry.voucherId)) continue;
    if (
      entry.partyLedgerId === params.partyLedgerId &&
      entry.section.toLowerCase() === params.tdsNatureSection.toLowerCase()
    ) {
      sum = addPaise(sum, entry.grossAmountPaise);
    }
  }
  return sum;
}

/**
 * Pure TDS calculator respecting effective-from nature rules, Ind/HUF vs Company rates,
 * Sec 206AA missing/invalid PAN 20% rule, and single / annual aggregate threshold limits.
 */
export function computeTdsDeduction(params: {
  readonly nature: TdsNatureRecord;
  readonly partyLedger?: LedgerRecord;
  readonly grossAmountPaise: Paise;
  readonly priorFyGrossForPartyPaise?: Paise;
  readonly forceDeduct?: boolean;
}): TdsComputationResult {
  const {
    nature,
    partyLedger,
    grossAmountPaise,
    priorFyGrossForPartyPaise = 0,
    forceDeduct = false,
  } = params;

  const pan = partyLedger?.party?.pan?.trim().toUpperCase() ?? '';
  const withoutPan = !isValidPan(pan);
  const category: TdsDeducteeCategory = partyLedger?.party?.tdsDeducteeCategory ?? 'ind_huf';
  const normalRate = category === 'others' ? nature.rateOthersBps : nature.rateIndHufBps;
  const appliedRateBps = withoutPan ? Math.max(normalRate, nature.noPanRateBps) : normalRate;

  const singleCrossed =
    nature.singleThresholdPaise > 0 && grossAmountPaise >= nature.singleThresholdPaise;
  const annualCrossed =
    nature.annualThresholdPaise > 0 &&
    addPaise(priorFyGrossForPartyPaise, grossAmountPaise) > nature.annualThresholdPaise;
  const noThresholdConfigured =
    nature.singleThresholdPaise === 0 && nature.annualThresholdPaise === 0;

  const thresholdCrossed = singleCrossed || annualCrossed || noThresholdConfigured || forceDeduct;
  const tdsAmountPaise =
    thresholdCrossed && grossAmountPaise > 0
      ? roundHalfUpRatio(grossAmountPaise, appliedRateBps, 10_000)
      : 0;
  const netPayablePaise = subPaise(grossAmountPaise, tdsAmountPaise);

  return {
    tdsNatureId: nature.id,
    section: nature.section,
    grossAmountPaise,
    withoutPan,
    thresholdCrossed,
    appliedRateBps,
    tdsAmountPaise,
    netPayablePaise,
  };
}

export interface TdsSectionSummaryRow {
  readonly section: string;
  readonly natureName: string;
  readonly deductionCount: number;
  readonly grossAmountPaise: Paise;
  readonly tdsAmountPaise: Paise;
  readonly withoutPanCount: number;
}

export interface TdsPartySummaryRow {
  readonly partyLedgerId: string;
  readonly partyName: string;
  readonly pan?: string;
  readonly section: string;
  readonly grossAmountPaise: Paise;
  readonly tdsAmountPaise: Paise;
  readonly withoutPan: boolean;
}

export interface TdsReportsSummary {
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly totalGrossPaise: Paise;
  readonly totalTdsDeductedPaise: Paise;
  readonly tdsPayableLedgerBalancePaise: Paise;
  readonly sectionSummary: readonly TdsSectionSummaryRow[];
  readonly partySummary: readonly TdsPartySummaryRow[];
}

export function buildTdsReportsSummary(params: {
  readonly tdsEntries: readonly TdsEntryRecord[];
  readonly tdsNatures: readonly TdsNatureRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly balancesByLedgerId: ReadonlyMap<string, LedgerBalanceBreakdown>;
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
}): TdsReportsSummary {
  const validVoucherIds = new Set(
    params.vouchers
      .filter(
        (v) =>
          !v.isDeleted &&
          v.status === 'posted' &&
          isDateInRange(v.dateIso, params.fromDateIso, params.toDateIso)
      )
      .map((v) => v.id)
  );
  const naturesById = new Map(params.tdsNatures.map((n) => [n.id, n]));
  const ledgersById = new Map(params.ledgers.map((l) => [l.id, l]));

  const secMap = new Map<string, TdsSectionSummaryRow>();
  const partyMap = new Map<string, TdsPartySummaryRow>();
  let totalGrossPaise = 0;
  let totalTdsDeductedPaise = 0;

  for (const row of params.tdsEntries) {
    if (!validVoucherIds.has(row.voucherId)) continue;
    totalGrossPaise = addPaise(totalGrossPaise, row.grossAmountPaise);
    totalTdsDeductedPaise = addPaise(totalTdsDeductedPaise, row.tdsAmountPaise);

    const nat = naturesById.get(row.tdsNatureId);
    const secPrev = secMap.get(row.section) ?? {
      section: row.section,
      natureName: nat?.name ?? row.section,
      deductionCount: 0,
      grossAmountPaise: 0,
      tdsAmountPaise: 0,
      withoutPanCount: 0,
    };
    secMap.set(row.section, {
      ...secPrev,
      deductionCount: secPrev.deductionCount + 1,
      grossAmountPaise: addPaise(secPrev.grossAmountPaise, row.grossAmountPaise),
      tdsAmountPaise: addPaise(secPrev.tdsAmountPaise, row.tdsAmountPaise),
      withoutPanCount: secPrev.withoutPanCount + (row.withoutPan ? 1 : 0),
    });

    const party = ledgersById.get(row.partyLedgerId);
    const pKey = `${row.partyLedgerId}__${row.section}`;
    const pPrev = partyMap.get(pKey) ?? {
      partyLedgerId: row.partyLedgerId,
      partyName: party?.name ?? row.partyLedgerId,
      pan: party?.party?.pan,
      section: row.section,
      grossAmountPaise: 0,
      tdsAmountPaise: 0,
      withoutPan: row.withoutPan,
    };
    partyMap.set(pKey, {
      ...pPrev,
      grossAmountPaise: addPaise(pPrev.grossAmountPaise, row.grossAmountPaise),
      tdsAmountPaise: addPaise(pPrev.tdsAmountPaise, row.tdsAmountPaise),
    });
  }

  let tdsPayableLedgerBalancePaise = 0;
  for (const l of params.ledgers) {
    if (!l.isDeleted && l.taxLedgerRole === 'tds_payable') {
      const bal = params.balancesByLedgerId.get(l.id);
      if (bal) {
        tdsPayableLedgerBalancePaise += -bal.closing.signedPaise;
      }
    }
  }

  return {
    fromDateIso: params.fromDateIso,
    toDateIso: params.toDateIso,
    totalGrossPaise,
    totalTdsDeductedPaise,
    tdsPayableLedgerBalancePaise,
    sectionSummary: Array.from(secMap.values()).sort((a, b) => a.section.localeCompare(b.section)),
    partySummary: Array.from(partyMap.values()).sort((a, b) =>
      a.partyName.localeCompare(b.partyName)
    ),
  };
}
