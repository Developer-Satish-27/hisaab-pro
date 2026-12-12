import { isDateInRange, type IsoDate } from '../../core/dates';
import { addPaise, subPaise, type Paise } from '../../core/money';
import { isValidGstin } from '../../core/validation';
import { DEFAULT_GROUP_IDS } from '../defaultGroups';
import type { LedgerBalanceBreakdown } from '../balances';
import type {
  CompanyRecord,
  LedgerRecord,
  PartyGstRegistrationType,
  VoucherGstLineRecord,
  VoucherRecord,
  VoucherTypeCode,
  VoucherTypeRecord,
} from '../types';

export interface GstHeadTotals {
  readonly cgstPaise: Paise;
  readonly sgstPaise: Paise;
  readonly igstPaise: Paise;
  readonly cessPaise: Paise;
  readonly totalPaise: Paise;
}

export interface GstSummaryReport {
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly outputTax: GstHeadTotals;
  readonly rcmTaxLiability: GstHeadTotals;
  readonly inputItc: GstHeadTotals;
  readonly netPayable: GstHeadTotals;
  readonly ledgerReconciliation: {
    readonly cgstNetLedgerPaise: Paise; // +ve = Cr (payable), -ve = Dr (ITC credit)
    readonly sgstNetLedgerPaise: Paise;
    readonly igstNetLedgerPaise: Paise;
    readonly cessNetLedgerPaise: Paise;
    readonly totalNetLedgerPaise: Paise;
  };
}

export interface Gstr1PartyWarning {
  readonly voucherId: string;
  readonly voucherNumber: string;
  readonly dateIso: IsoDate;
  readonly partyName: string;
  readonly code: 'MISSING_GSTIN' | 'INVALID_GSTIN';
  readonly gstin?: string;
}

export interface Gstr1B2bRow {
  readonly voucherId: string;
  readonly voucherNumber: string;
  readonly dateIso: IsoDate;
  readonly partyName: string;
  readonly partyGstin: string;
  readonly placeOfSupply: string;
  readonly isReverseCharge: boolean;
  readonly taxablePaise: Paise;
  readonly cgstPaise: Paise;
  readonly sgstPaise: Paise;
  readonly igstPaise: Paise;
  readonly cessPaise: Paise;
  readonly invoiceValuePaise: Paise;
}

export interface Gstr1B2cRow {
  readonly bucket: 'B2CL' | 'B2CS';
  readonly placeOfSupply: string;
  readonly gstRateBps: number;
  readonly taxablePaise: Paise;
  readonly cgstPaise: Paise;
  readonly sgstPaise: Paise;
  readonly igstPaise: Paise;
  readonly cessPaise: Paise;
}

export interface Gstr1HsnRow {
  readonly hsnCode: string;
  readonly taxablePaise: Paise;
  readonly cgstPaise: Paise;
  readonly sgstPaise: Paise;
  readonly igstPaise: Paise;
  readonly cessPaise: Paise;
  readonly totalTaxPaise: Paise;
}

export interface Gstr1SummaryReport {
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly b2b: readonly Gstr1B2bRow[];
  readonly b2c: readonly Gstr1B2cRow[];
  readonly cdnr: readonly Gstr1B2bRow[];
  readonly hsnSummary: readonly Gstr1HsnRow[];
  readonly warnings: readonly Gstr1PartyWarning[];
}

export interface Gstr3bSummaryReport {
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly outwardTaxable31a: {
    readonly taxablePaise: Paise;
    readonly igstPaise: Paise;
    readonly cgstPaise: Paise;
    readonly sgstPaise: Paise;
    readonly cessPaise: Paise;
  };
  readonly outwardExemptNilComp31c: {
    readonly taxablePaise: Paise;
  };
  readonly inwardRcm31d: {
    readonly taxablePaise: Paise;
    readonly igstPaise: Paise;
    readonly cgstPaise: Paise;
    readonly sgstPaise: Paise;
    readonly cessPaise: Paise;
  };
  readonly eligibleItc4a: {
    readonly igstPaise: Paise;
    readonly cgstPaise: Paise;
    readonly sgstPaise: Paise;
    readonly cessPaise: Paise;
  };
  readonly netTaxPayable: GstHeadTotals;
}

function makeZeroHeads(): GstHeadTotals {
  return { cgstPaise: 0, sgstPaise: 0, igstPaise: 0, cessPaise: 0, totalPaise: 0 };
}

function addHeads(
  a: GstHeadTotals,
  cgst: Paise,
  sgst: Paise,
  igst: Paise,
  cess: Paise,
  sign = 1
): GstHeadTotals {
  const cgstPaise = a.cgstPaise + sign * cgst;
  const sgstPaise = a.sgstPaise + sign * sgst;
  const igstPaise = a.igstPaise + sign * igst;
  const cessPaise = a.cessPaise + sign * cess;
  return {
    cgstPaise,
    sgstPaise,
    igstPaise,
    cessPaise,
    totalPaise: cgstPaise + sgstPaise + igstPaise + cessPaise,
  };
}

function getEffectiveGstVouchers(params: {
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly gstLines: readonly VoucherGstLineRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
}) {
  const vtMap = new Map(params.voucherTypes.map((t) => [t.id, t]));
  const voucherMap = new Map<string, { voucher: VoucherRecord; code: VoucherTypeCode }>();
  for (const v of params.vouchers) {
    if (v.isDeleted || v.status === 'cancelled') continue;
    if (!isDateInRange(v.dateIso, params.fromDateIso, params.toDateIso)) continue;
    const vt = vtMap.get(v.voucherTypeId);
    if (!vt) continue;
    voucherMap.set(v.id, { voucher: v, code: vt.code });
  }
  const lines = params.gstLines.filter((l) => voucherMap.has(l.voucherId));
  return { voucherMap, lines };
}

export function buildGstSummaryReport(params: {
  readonly company: CompanyRecord;
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly gstLines: readonly VoucherGstLineRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly balancesByLedgerId: ReadonlyMap<string, LedgerBalanceBreakdown>;
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
}): GstSummaryReport {
  const { voucherMap, lines } = getEffectiveGstVouchers(params);
  const isComposition = (params.company.gstRegistrationType ?? 'Regular') === 'Composition';

  let outputTax = makeZeroHeads();
  let rcmTaxLiability = makeZeroHeads();
  let inputItc = makeZeroHeads();

  for (const line of lines) {
    const vInfo = voucherMap.get(line.voucherId);
    if (!vInfo) continue;
    const sign = vInfo.code === 'CREDIT_NOTE' || vInfo.code === 'DEBIT_NOTE' ? -1 : 1;

    if (line.supplyDirection === 'output') {
      outputTax = addHeads(
        outputTax,
        line.cgstPaise,
        line.sgstPaise,
        line.igstPaise,
        line.cessPaise,
        sign
      );
    } else if (line.isReverseCharge) {
      rcmTaxLiability = addHeads(
        rcmTaxLiability,
        line.cgstPaise,
        line.sgstPaise,
        line.igstPaise,
        line.cessPaise,
        sign
      );
      if (!isComposition) {
        inputItc = addHeads(
          inputItc,
          line.cgstPaise,
          line.sgstPaise,
          line.igstPaise,
          line.cessPaise,
          sign
        );
      }
    } else if (!isComposition) {
      inputItc = addHeads(
        inputItc,
        line.cgstPaise,
        line.sgstPaise,
        line.igstPaise,
        line.cessPaise,
        sign
      );
    }
  }

  const netPayable: GstHeadTotals = {
    cgstPaise: subPaise(
      addPaise(outputTax.cgstPaise, rcmTaxLiability.cgstPaise),
      inputItc.cgstPaise
    ),
    sgstPaise: subPaise(
      addPaise(outputTax.sgstPaise, rcmTaxLiability.sgstPaise),
      inputItc.sgstPaise
    ),
    igstPaise: subPaise(
      addPaise(outputTax.igstPaise, rcmTaxLiability.igstPaise),
      inputItc.igstPaise
    ),
    cessPaise: subPaise(
      addPaise(outputTax.cessPaise, rcmTaxLiability.cessPaise),
      inputItc.cessPaise
    ),
    totalPaise: subPaise(
      addPaise(outputTax.totalPaise, rcmTaxLiability.totalPaise),
      inputItc.totalPaise
    ),
  };

  // Ledger reconciliation from Duties & Taxes ledgers (-signedPaise = net Cr payable; +signedPaise = Dr ITC)
  let cgstNetLedgerPaise = 0;
  let sgstNetLedgerPaise = 0;
  let igstNetLedgerPaise = 0;
  let cessNetLedgerPaise = 0;

  for (const ledger of params.ledgers) {
    if (ledger.isDeleted || ledger.groupId !== DEFAULT_GROUP_IDS.DUTIES_TAXES) continue;
    const role = ledger.taxLedgerRole;
    if (!role || role === 'tds_payable' || role === 'round_off') continue;
    const bal = params.balancesByLedgerId.get(ledger.id);
    // In Period/Closing balances, signedPaise > 0 means Dr (ITC), < 0 means Cr (Payable) -> negate for payable
    const netCrPayable = bal ? -bal.closing.signedPaise : 0;
    if (role === 'cgst_output' || role === 'cgst_input') cgstNetLedgerPaise += netCrPayable;
    if (role === 'sgst_output' || role === 'sgst_input') sgstNetLedgerPaise += netCrPayable;
    if (role === 'igst_output' || role === 'igst_input') igstNetLedgerPaise += netCrPayable;
    if (role === 'cess_output' || role === 'cess_input') cessNetLedgerPaise += netCrPayable;
  }

  return {
    fromDateIso: params.fromDateIso,
    toDateIso: params.toDateIso,
    outputTax,
    rcmTaxLiability,
    inputItc,
    netPayable,
    ledgerReconciliation: {
      cgstNetLedgerPaise,
      sgstNetLedgerPaise,
      igstNetLedgerPaise,
      cessNetLedgerPaise,
      totalNetLedgerPaise:
        cgstNetLedgerPaise + sgstNetLedgerPaise + igstNetLedgerPaise + cessNetLedgerPaise,
    },
  };
}

export function buildGstr1SummaryReport(params: {
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly gstLines: readonly VoucherGstLineRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
}): Gstr1SummaryReport {
  const { voucherMap, lines } = getEffectiveGstVouchers(params);
  const ledgersById = new Map(params.ledgers.map((l) => [l.id, l]));

  const outputLines = lines.filter((l) => l.supplyDirection === 'output');
  const byVoucher = new Map<string, VoucherGstLineRecord[]>();
  for (const l of outputLines) {
    const arr = byVoucher.get(l.voucherId) ?? [];
    arr.push(l);
    byVoucher.set(l.voucherId, arr);
  }

  const b2b: Gstr1B2bRow[] = [];
  const cdnr: Gstr1B2bRow[] = [];
  const b2cBuckets = new Map<string, Gstr1B2cRow>();
  const hsnMap = new Map<string, Gstr1HsnRow>();
  const warnings: Gstr1PartyWarning[] = [];

  for (const [voucherId, vLines] of byVoucher.entries()) {
    const vInfo = voucherMap.get(voucherId);
    const first = vLines[0];
    if (!vInfo || !first) continue;
    const party = first.partyLedgerId ? ledgersById.get(first.partyLedgerId) : undefined;
    const partyName = party?.name ?? 'Cash / Counter Sale';
    const gstin = (first.partyGstin ?? party?.party?.gstin ?? '').trim().toUpperCase();
    const regType: PartyGstRegistrationType = first.partyRegistrationType;

    if (regType === 'Regular') {
      if (!gstin) {
        warnings.push({
          voucherId,
          voucherNumber: vInfo.voucher.voucherNumber,
          dateIso: vInfo.voucher.dateIso,
          partyName,
          code: 'MISSING_GSTIN',
        });
      } else if (!isValidGstin(gstin)) {
        warnings.push({
          voucherId,
          voucherNumber: vInfo.voucher.voucherNumber,
          dateIso: vInfo.voucher.dateIso,
          partyName,
          code: 'INVALID_GSTIN',
          gstin,
        });
      }
    }

    const vTaxable = vLines.reduce((acc, l) => addPaise(acc, l.taxablePaise), 0);
    const vCgst = vLines.reduce((acc, l) => addPaise(acc, l.cgstPaise), 0);
    const vSgst = vLines.reduce((acc, l) => addPaise(acc, l.sgstPaise), 0);
    const vIgst = vLines.reduce((acc, l) => addPaise(acc, l.igstPaise), 0);
    const vCess = vLines.reduce((acc, l) => addPaise(acc, l.cessPaise), 0);
    const vTotal = vTaxable + vCgst + vSgst + vIgst + vCess + first.roundOffPaise;

    if (vInfo.code === 'CREDIT_NOTE') {
      cdnr.push({
        voucherId,
        voucherNumber: vInfo.voucher.voucherNumber,
        dateIso: vInfo.voucher.dateIso,
        partyName,
        partyGstin: gstin || 'URP',
        placeOfSupply: first.placeOfSupply,
        isReverseCharge: first.isReverseCharge,
        taxablePaise: vTaxable,
        cgstPaise: vCgst,
        sgstPaise: vSgst,
        igstPaise: vIgst,
        cessPaise: vCess,
        invoiceValuePaise: vTotal,
      });
    } else if (regType === 'Regular' && gstin && isValidGstin(gstin)) {
      b2b.push({
        voucherId,
        voucherNumber: vInfo.voucher.voucherNumber,
        dateIso: vInfo.voucher.dateIso,
        partyName,
        partyGstin: gstin,
        placeOfSupply: first.placeOfSupply,
        isReverseCharge: first.isReverseCharge,
        taxablePaise: vTaxable,
        cgstPaise: vCgst,
        sgstPaise: vSgst,
        igstPaise: vIgst,
        cessPaise: vCess,
        invoiceValuePaise: vTotal,
      });
    } else {
      const bucket: 'B2CL' | 'B2CS' =
        first.supplyType === 'inter' && vTotal > 25_000_000 ? 'B2CL' : 'B2CS';
      for (const l of vLines) {
        const key = `${bucket}__${l.placeOfSupply}__${String(l.gstRateBps)}`;
        const prev = b2cBuckets.get(key) ?? {
          bucket,
          placeOfSupply: l.placeOfSupply,
          gstRateBps: l.gstRateBps,
          taxablePaise: 0,
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 0,
          cessPaise: 0,
        };
        b2cBuckets.set(key, {
          ...prev,
          taxablePaise: addPaise(prev.taxablePaise, l.taxablePaise),
          cgstPaise: addPaise(prev.cgstPaise, l.cgstPaise),
          sgstPaise: addPaise(prev.sgstPaise, l.sgstPaise),
          igstPaise: addPaise(prev.igstPaise, l.igstPaise),
          cessPaise: addPaise(prev.cessPaise, l.cessPaise),
        });
      }
    }

    const hsnSign = vInfo.code === 'CREDIT_NOTE' ? -1 : 1;
    for (const l of vLines) {
      const hsn = l.hsnCode?.trim() || 'UNSPECIFIED';
      const prev = hsnMap.get(hsn) ?? {
        hsnCode: hsn,
        taxablePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        cessPaise: 0,
        totalTaxPaise: 0,
      };
      const lineTax = l.cgstPaise + l.sgstPaise + l.igstPaise + l.cessPaise;
      hsnMap.set(hsn, {
        hsnCode: hsn,
        taxablePaise: prev.taxablePaise + hsnSign * l.taxablePaise,
        cgstPaise: prev.cgstPaise + hsnSign * l.cgstPaise,
        sgstPaise: prev.sgstPaise + hsnSign * l.sgstPaise,
        igstPaise: prev.igstPaise + hsnSign * l.igstPaise,
        cessPaise: prev.cessPaise + hsnSign * l.cessPaise,
        totalTaxPaise: prev.totalTaxPaise + hsnSign * lineTax,
      });
    }
  }

  return {
    fromDateIso: params.fromDateIso,
    toDateIso: params.toDateIso,
    b2b,
    b2c: Array.from(b2cBuckets.values()),
    cdnr,
    hsnSummary: Array.from(hsnMap.values()).sort((a, b) => a.hsnCode.localeCompare(b.hsnCode)),
    warnings,
  };
}

export function buildGstr3bSummaryReport(params: {
  readonly company: CompanyRecord;
  readonly vouchers: readonly VoucherRecord[];
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly gstLines: readonly VoucherGstLineRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
}): Gstr3bSummaryReport {
  const { voucherMap, lines } = getEffectiveGstVouchers(params);
  const isComposition = (params.company.gstRegistrationType ?? 'Regular') === 'Composition';

  const outward31a = { taxablePaise: 0, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 };
  const outward31c = { taxablePaise: 0 };
  const rcm31d = { taxablePaise: 0, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 };
  const itc4a = { igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 };

  for (const l of lines) {
    const vInfo = voucherMap.get(l.voucherId);
    if (!vInfo) continue;
    const sign = vInfo.code === 'CREDIT_NOTE' || vInfo.code === 'DEBIT_NOTE' ? -1 : 1;

    if (l.supplyDirection === 'output') {
      const hasTax = l.gstRateBps > 0 || l.cessRateBps > 0;
      if (hasTax && !isComposition) {
        outward31a.taxablePaise += sign * l.taxablePaise;
        outward31a.igstPaise += sign * l.igstPaise;
        outward31a.cgstPaise += sign * l.cgstPaise;
        outward31a.sgstPaise += sign * l.sgstPaise;
        outward31a.cessPaise += sign * l.cessPaise;
      } else {
        outward31c.taxablePaise += sign * l.taxablePaise;
      }
    } else {
      if (l.isReverseCharge) {
        rcm31d.taxablePaise += sign * l.taxablePaise;
        rcm31d.igstPaise += sign * l.igstPaise;
        rcm31d.cgstPaise += sign * l.cgstPaise;
        rcm31d.sgstPaise += sign * l.sgstPaise;
        rcm31d.cessPaise += sign * l.cessPaise;
      }
      if (!isComposition) {
        itc4a.igstPaise += sign * l.igstPaise;
        itc4a.cgstPaise += sign * l.cgstPaise;
        itc4a.sgstPaise += sign * l.sgstPaise;
        itc4a.cessPaise += sign * l.cessPaise;
      }
    }
  }

  const netIgst = outward31a.igstPaise + rcm31d.igstPaise - itc4a.igstPaise;
  const netCgst = outward31a.cgstPaise + rcm31d.cgstPaise - itc4a.cgstPaise;
  const netSgst = outward31a.sgstPaise + rcm31d.sgstPaise - itc4a.sgstPaise;
  const netCess = outward31a.cessPaise + rcm31d.cessPaise - itc4a.cessPaise;

  return {
    fromDateIso: params.fromDateIso,
    toDateIso: params.toDateIso,
    outwardTaxable31a: outward31a,
    outwardExemptNilComp31c: outward31c,
    inwardRcm31d: rcm31d,
    eligibleItc4a: itc4a,
    netTaxPayable: {
      cgstPaise: netCgst,
      sgstPaise: netSgst,
      igstPaise: netIgst,
      cessPaise: netCess,
      totalPaise: netCgst + netSgst + netIgst + netCess,
    },
  };
}
