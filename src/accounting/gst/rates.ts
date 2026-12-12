import { compareIsoDates, type IsoDate } from '../../core/dates';
import { extractStateFromGstin, toNameKey } from '../../core/validation';
import type { GstRateRuleRecord, LedgerRecord, StockItemRecord } from '../types';

export interface ResolvedGstRate {
  readonly gstRateBps: number;
  readonly cessRateBps: number;
  readonly hsnCode?: string;
  readonly source:
    'item_rule' | 'item_field' | 'ledger_rule' | 'ledger_field' | 'hsn_rule' | 'company_default';
}

function pickLatestRule(
  rules: readonly GstRateRuleRecord[],
  voucherDateIso: IsoDate,
  predicate: (r: GstRateRuleRecord) => boolean
): GstRateRuleRecord | undefined {
  let best: GstRateRuleRecord | undefined;
  for (const r of rules) {
    if (r.isDeleted || !predicate(r)) continue;
    if (compareIsoDates(r.effectiveFromIso, voucherDateIso) > 0) continue;
    if (!best || compareIsoDates(r.effectiveFromIso, best.effectiveFromIso) > 0) {
      best = r;
    } else if (
      compareIsoDates(r.effectiveFromIso, best.effectiveFromIso) === 0 &&
      r.updatedAt > best.updatedAt
    ) {
      best = r;
    }
  }
  return best;
}

/**
 * Resolves effective GST rate & Cess on `voucherDateIso` respecting:
 * Item -> Ledger -> HSN -> Company Default (never mutating past vouchers when future rates change).
 */
export function resolveEffectiveGstRate(params: {
  readonly voucherDateIso: IsoDate;
  readonly stockItem?: StockItemRecord;
  readonly ledger?: LedgerRecord;
  readonly hsnCodeOverride?: string;
  readonly rateRules: readonly GstRateRuleRecord[];
  readonly companyDefaultRateBps?: number;
}): ResolvedGstRate {
  const {
    voucherDateIso,
    stockItem,
    ledger,
    hsnCodeOverride,
    rateRules,
    companyDefaultRateBps = 1800,
  } = params;
  const effectiveHsn =
    (hsnCodeOverride ?? stockItem?.hsnCode ?? ledger?.hsnCode)?.trim().toUpperCase() || undefined;

  if (stockItem) {
    const itemRule = pickLatestRule(
      rateRules,
      voucherDateIso,
      (r) => r.scope === 'stock_item' && r.targetKey === stockItem.id
    );
    if (itemRule) {
      return {
        gstRateBps: itemRule.gstRateBps,
        cessRateBps: itemRule.cessRateBps,
        hsnCode: effectiveHsn,
        source: 'item_rule',
      };
    }
    if (stockItem.gstRateBps !== undefined) {
      return {
        gstRateBps: stockItem.gstRateBps,
        cessRateBps: 0,
        hsnCode: effectiveHsn,
        source: 'item_field',
      };
    }
  }

  if (ledger) {
    const ledgerRule = pickLatestRule(
      rateRules,
      voucherDateIso,
      (r) => r.scope === 'ledger' && r.targetKey === ledger.id
    );
    if (ledgerRule) {
      return {
        gstRateBps: ledgerRule.gstRateBps,
        cessRateBps: ledgerRule.cessRateBps,
        hsnCode: effectiveHsn,
        source: 'ledger_rule',
      };
    }
    if (ledger.gstRateBps !== undefined) {
      return {
        gstRateBps: ledger.gstRateBps,
        cessRateBps: 0,
        hsnCode: effectiveHsn,
        source: 'ledger_field',
      };
    }
  }

  if (effectiveHsn) {
    const hsnKey = toNameKey(effectiveHsn);
    const hsnRule = pickLatestRule(
      rateRules,
      voucherDateIso,
      (r) => r.scope === 'hsn' && toNameKey(r.targetKey ?? '') === hsnKey
    );
    if (hsnRule) {
      return {
        gstRateBps: hsnRule.gstRateBps,
        cessRateBps: hsnRule.cessRateBps,
        hsnCode: effectiveHsn,
        source: 'hsn_rule',
      };
    }
  }

  const defaultRule = pickLatestRule(rateRules, voucherDateIso, (r) => r.scope === 'default');
  if (defaultRule) {
    return {
      gstRateBps: defaultRule.gstRateBps,
      cessRateBps: defaultRule.cessRateBps,
      hsnCode: effectiveHsn,
      source: 'company_default',
    };
  }

  return {
    gstRateBps: companyDefaultRateBps,
    cessRateBps: 0,
    hsnCode: effectiveHsn,
    source: 'company_default',
  };
}

export function resolvePlaceOfSupply(params: {
  readonly explicitPlaceOfSupply?: string;
  readonly partyLedger?: LedgerRecord;
  readonly companyState: string;
}): string {
  const explicit = params.explicitPlaceOfSupply?.trim();
  if (explicit) return explicit;
  const partyState = params.partyLedger?.party?.state?.trim();
  if (partyState) return partyState;
  const gstinState = params.partyLedger?.party?.gstin
    ? extractStateFromGstin(params.partyLedger.party.gstin)
    : undefined;
  return gstinState ?? params.companyState;
}

export function isInterStateSupply(companyState: string, placeOfSupply: string): boolean {
  return toNameKey(companyState) !== toNameKey(placeOfSupply);
}
