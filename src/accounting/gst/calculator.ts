import type { IsoDate } from '../../core/dates';
import { addPaise, roundHalfUpRatio, type Paise } from '../../core/money';
import type {
  CompanyRecord,
  GstRateRuleRecord,
  GstRegistrationType,
  GstRoundingPolicy,
  LedgerRecord,
  PartyGstRegistrationType,
  StockItemRecord,
  VoucherTypeCode,
} from '../types';
import { isInterStateSupply, resolveEffectiveGstRate, resolvePlaceOfSupply } from './rates';

export interface GstTaxableLineInput {
  readonly taxablePaise: Paise;
  readonly hsnCode?: string;
  readonly stockItem?: StockItemRecord;
  readonly ledger?: LedgerRecord;
  readonly gstRateBpsOverride?: number;
  readonly cessRateBpsOverride?: number;
}

export interface ComputedGstLine {
  readonly index: number;
  readonly hsnCode?: string;
  readonly taxablePaise: Paise;
  readonly gstRateBps: number;
  readonly cessRateBps: number;
  readonly cgstPaise: Paise;
  readonly sgstPaise: Paise;
  readonly igstPaise: Paise;
  readonly cessPaise: Paise;
}

export interface InvoiceGstCalculation {
  readonly supplyDirection: 'output' | 'input';
  readonly supplyType: 'intra' | 'inter';
  readonly companyGstType: GstRegistrationType;
  readonly partyRegistrationType: PartyGstRegistrationType;
  readonly placeOfSupply: string;
  readonly isReverseCharge: boolean;
  readonly roundingPolicy: GstRoundingPolicy;
  readonly taxCollected: boolean;
  readonly lines: readonly ComputedGstLine[];
  readonly totalTaxablePaise: Paise;
  readonly totalCgstPaise: Paise;
  readonly totalSgstPaise: Paise;
  readonly totalIgstPaise: Paise;
  readonly totalCessPaise: Paise;
  readonly roundOffPaise: Paise;
  readonly grandTotalPaise: Paise;
}

export function inferPartyGstRegistrationType(party?: LedgerRecord): PartyGstRegistrationType {
  if (!party?.party) return 'Unregistered';
  if (party.party.gstRegistrationType) return party.party.gstRegistrationType;
  return party.party.gstin?.trim() ? 'Regular' : 'Unregistered';
}

/**
 * Pure GST tax calculator for Sales, Purchase, Credit Note, and Debit Note.
 * Supports intra (CGST+SGST) vs inter (IGST), Composition/Unregistered (0 outward tax),
 * Reverse Charge, and configurable line-level vs invoice-level half-up rounding.
 */
export function calculateInvoiceGst(params: {
  readonly company: CompanyRecord;
  readonly voucherTypeCode: VoucherTypeCode;
  readonly voucherDateIso: IsoDate;
  readonly partyLedger?: LedgerRecord;
  readonly explicitPlaceOfSupply?: string;
  readonly isReverseCharge?: boolean;
  readonly roundingPolicy?: GstRoundingPolicy;
  readonly applyRoundOff?: boolean;
  readonly lines: readonly GstTaxableLineInput[];
  readonly rateRules: readonly GstRateRuleRecord[];
  readonly companyDefaultRateBps?: number;
}): InvoiceGstCalculation {
  const {
    company,
    voucherTypeCode,
    voucherDateIso,
    partyLedger,
    explicitPlaceOfSupply,
    isReverseCharge = false,
    roundingPolicy = 'invoice',
    applyRoundOff = true,
    lines,
    rateRules,
    companyDefaultRateBps = 1800,
  } = params;

  const supplyDirection: 'output' | 'input' =
    voucherTypeCode === 'PURCHASE' || voucherTypeCode === 'DEBIT_NOTE' ? 'input' : 'output';
  const companyGstType: GstRegistrationType =
    company.gstRegistrationType ??
    (company.features.enableGst ? (company.gstin ? 'Regular' : 'Unregistered') : 'Unregistered');
  const partyRegistrationType = inferPartyGstRegistrationType(partyLedger);
  const placeOfSupply = resolvePlaceOfSupply({
    explicitPlaceOfSupply,
    partyLedger,
    companyState: company.state,
  });
  const interState = isInterStateSupply(company.state, placeOfSupply);
  const supplyType: 'intra' | 'inter' = interState ? 'inter' : 'intra';

  // Composition & Unregistered dealers do NOT collect output GST on Sales/Credit Notes
  const taxCollected =
    company.features.enableGst &&
    !(
      supplyDirection === 'output' &&
      (companyGstType === 'Composition' || companyGstType === 'Unregistered')
    );

  const resolvedMeta = lines.map((line, index) => {
    const resolved = resolveEffectiveGstRate({
      voucherDateIso,
      stockItem: line.stockItem,
      ledger: line.ledger,
      hsnCodeOverride: line.hsnCode,
      rateRules,
      companyDefaultRateBps,
    });
    const gstRateBps = taxCollected ? (line.gstRateBpsOverride ?? resolved.gstRateBps) : 0;
    const cessRateBps = taxCollected ? (line.cessRateBpsOverride ?? resolved.cessRateBps) : 0;
    return {
      index,
      hsnCode: resolved.hsnCode ?? line.hsnCode,
      taxablePaise: Math.max(0, line.taxablePaise),
      gstRateBps,
      cessRateBps,
    };
  });

  const totalTaxablePaise = resolvedMeta.reduce((acc, l) => addPaise(acc, l.taxablePaise), 0);

  let computedLines: ComputedGstLine[];

  if (roundingPolicy === 'line' || resolvedMeta.length <= 1) {
    computedLines = resolvedMeta.map((l) => {
      const igstPaise =
        taxCollected && interState ? roundHalfUpRatio(l.taxablePaise, l.gstRateBps, 10_000) : 0;
      const halfTax =
        taxCollected && !interState ? roundHalfUpRatio(l.taxablePaise, l.gstRateBps, 20_000) : 0;
      const cessPaise = taxCollected ? roundHalfUpRatio(l.taxablePaise, l.cessRateBps, 10_000) : 0;
      return {
        index: l.index,
        hsnCode: l.hsnCode,
        taxablePaise: l.taxablePaise,
        gstRateBps: l.gstRateBps,
        cessRateBps: l.cessRateBps,
        cgstPaise: halfTax,
        sgstPaise: halfTax,
        igstPaise,
        cessPaise,
      };
    });
  } else {
    // Invoice-level rounding: sum taxable per (gstRateBps, cessRateBps), compute tax once, allocate across lines
    const mutableLines = resolvedMeta.map((l) => ({
      ...l,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      cessPaise: 0,
    }));
    const groupsByRate = new Map<string, typeof mutableLines>();
    for (const l of mutableLines) {
      const key = `${String(l.gstRateBps)}__${String(l.cessRateBps)}`;
      const bucket = groupsByRate.get(key) ?? [];
      bucket.push(l);
      groupsByRate.set(key, bucket);
    }

    for (const bucket of groupsByRate.values()) {
      const sample = bucket[0];
      if (!sample || !taxCollected) continue;
      const bucketTaxable = bucket.reduce((acc, row) => addPaise(acc, row.taxablePaise), 0);
      if (bucketTaxable <= 0) continue;

      const targetHalf = !interState
        ? roundHalfUpRatio(bucketTaxable, sample.gstRateBps, 20_000)
        : 0;
      const targetIgst = interState
        ? roundHalfUpRatio(bucketTaxable, sample.gstRateBps, 10_000)
        : 0;
      const targetCess = roundHalfUpRatio(bucketTaxable, sample.cessRateBps, 10_000);

      let remHalf = targetHalf;
      let remIgst = targetIgst;
      let remCess = targetCess;

      bucket.forEach((row, bIdx) => {
        const isLast = bIdx === bucket.length - 1;
        const rowHalf = isLast
          ? remHalf
          : roundHalfUpRatio(targetHalf, row.taxablePaise, bucketTaxable);
        const rowIgst = isLast
          ? remIgst
          : roundHalfUpRatio(targetIgst, row.taxablePaise, bucketTaxable);
        const rowCess = isLast
          ? remCess
          : roundHalfUpRatio(targetCess, row.taxablePaise, bucketTaxable);
        row.cgstPaise = rowHalf;
        row.sgstPaise = rowHalf;
        row.igstPaise = rowIgst;
        row.cessPaise = rowCess;
        remHalf -= rowHalf;
        remIgst -= rowIgst;
        remCess -= rowCess;
      });
    }

    computedLines = mutableLines;
  }

  const totalCgstPaise = computedLines.reduce((acc, l) => addPaise(acc, l.cgstPaise), 0);
  const totalSgstPaise = computedLines.reduce((acc, l) => addPaise(acc, l.sgstPaise), 0);
  const totalIgstPaise = computedLines.reduce((acc, l) => addPaise(acc, l.igstPaise), 0);
  const totalCessPaise = computedLines.reduce((acc, l) => addPaise(acc, l.cessPaise), 0);

  const grossBeforeRound = addPaise(
    totalTaxablePaise,
    addPaise(addPaise(totalCgstPaise, totalSgstPaise), addPaise(totalIgstPaise, totalCessPaise))
  );
  const roundedPaise = applyRoundOff
    ? Math.floor((grossBeforeRound + 50) / 100) * 100
    : grossBeforeRound;
  const roundOffPaise = roundedPaise - grossBeforeRound;

  return {
    supplyDirection,
    supplyType,
    companyGstType,
    partyRegistrationType,
    placeOfSupply,
    isReverseCharge,
    roundingPolicy,
    taxCollected,
    lines: computedLines,
    totalTaxablePaise,
    totalCgstPaise,
    totalSgstPaise,
    totalIgstPaise,
    totalCessPaise,
    roundOffPaise,
    grandTotalPaise: roundedPaise,
  };
}
