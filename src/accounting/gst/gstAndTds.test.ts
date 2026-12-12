import { describe, expect, it } from 'vitest';
import { computeAllLedgerBalances } from '../balances';
import { createDefaultGroups, DEFAULT_GROUP_IDS } from '../defaultGroups';
import { createDefaultVoucherTypes } from '../defaultLedgers';
import {
  createDefaultGstRateRules,
  createDefaultHsnSacCodes,
  createDefaultTdsNatures,
  GST_TDS_RATES_VERIFIED_ISO,
} from '../defaultTaxMasters';
import type {
  CompanyRecord,
  GstRateRuleRecord,
  LedgerRecord,
  StockItemRecord,
  TdsEntryRecord,
  TdsNatureRecord,
  VoucherEntryRecord,
  VoucherGstLineRecord,
  VoucherRecord,
} from '../types';
import {
  computeGstinCheckChar,
  extractStateFromGstin,
  isValidGstin,
  validateGstin,
} from '../../core/validation';
import {
  buildGstSummaryReport,
  buildGstr1SummaryReport,
  buildGstr3bSummaryReport,
  calculateInvoiceGst,
  resolveEffectiveGstRate,
  resolvePlaceOfSupply,
} from './index';
import {
  buildTdsReportsSummary,
  computePriorFyTdsBaseForParty,
  computeTdsDeduction,
  resolveEffectiveTdsNature,
} from '../tds';

function makeCompany(overrides?: Partial<CompanyRecord>): CompanyRecord {
  const now = '2026-04-01T00:00:00.000Z';
  return {
    id: 'comp-1',
    dbName: 'company_comp-1',
    name: 'Apex Traders',
    nameKey: 'apextraders',
    address: 'Mumbai, MH',
    state: 'Maharashtra',
    fyStartIso: '2026-04-01',
    booksBeginIso: '2026-04-01',
    gstin: '27ABCDE1234F1Z0',
    gstRegistrationType: 'Regular',
    currencySymbol: '₹',
    features: {
      enableGst: true,
      enableInventory: true,
      enableGodowns: false,
      enableBillWise: true,
      enableTds: true,
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeLedger(
  id: string,
  name: string,
  groupId: string,
  overrides?: Partial<LedgerRecord>
): LedgerRecord {
  const now = '2026-04-01T00:00:00.000Z';
  return {
    id,
    name,
    nameKey: name.toLowerCase().replace(/\s+/g, ''),
    groupId,
    openingBalancePaise: 0,
    openingBalanceSide: 'Dr',
    isBillWise: false,
    isSystem: false,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Phase 7 GSTIN Checksum & Validation', () => {
  it('validates official Mod-36 GSTN checksum, state code, and malformed formats', () => {
    expect(computeGstinCheckChar('27ABCDE1234F1Z')).toBe('0');
    expect(computeGstinCheckChar('07ABCDE1234F1Z')).toBe('2');

    expect(isValidGstin('27ABCDE1234F1Z0')).toBe(true);
    expect(isValidGstin('07ABCDE1234F1Z2')).toBe(true);
    expect(extractStateFromGstin('27ABCDE1234F1Z0')).toBe('Maharashtra');
    expect(extractStateFromGstin('07ABCDE1234F1Z2')).toBe('Delhi');

    expect(isValidGstin('27ABCDE1234F1Z5')).toBe(false);
    expect(validateGstin('27ABCDE1234F1Z5')).toMatchObject({
      valid: false,
      validFormat: true,
      validState: true,
      validChecksum: false,
    });
    expect(validateGstin('99ABCDE1234F1Z0')).toMatchObject({
      valid: false,
      validFormat: true,
      validState: false,
    });
    expect(validateGstin('27ABC')).toMatchObject({ valid: false, validFormat: false });
    expect(validateGstin('').valid).toBe(false);
  });
});

describe('Phase 7 GST Rate Resolution, Calculation, Rounding & Composition/RCM', () => {
  const rateRules = createDefaultGstRateRules('2026-04-01T00:00:00.000Z');
  const hsnSeed = createDefaultHsnSacCodes('2026-04-01T00:00:00.000Z');

  it('includes verified default seeds up to 2026-12-12', () => {
    expect(GST_TDS_RATES_VERIFIED_ISO).toBe('2026-12-12');
    expect(rateRules.length).toBeGreaterThanOrEqual(4);
    expect(hsnSeed.length).toBeGreaterThanOrEqual(5);
  });

  it('respects effectiveFromIso dates so old vouchers keep historical rates', () => {
    const customRules: GstRateRuleRecord[] = [
      {
        id: 'r-old',
        label: 'Apparel Old 12%',
        scope: 'hsn',
        targetKey: '6203',
        gstRateBps: 1200,
        cessRateBps: 0,
        effectiveFromIso: '2024-04-01',
        isDeleted: false,
        createdAt: '2024-04-01T00:00:00.000Z',
        updatedAt: '2024-04-01T00:00:00.000Z',
      },
      {
        id: 'r-new',
        label: 'Apparel Revised 5%',
        scope: 'hsn',
        targetKey: '6203',
        gstRateBps: 500,
        cessRateBps: 0,
        effectiveFromIso: '2026-04-01',
        isDeleted: false,
        createdAt: '2026-04-01T00:00:00.000Z',
        updatedAt: '2026-04-01T00:00:00.000Z',
      },
    ];

    const pastResolved = resolveEffectiveGstRate({
      voucherDateIso: '2025-11-15',
      hsnCodeOverride: '6203',
      rateRules: customRules,
    });
    expect(pastResolved.gstRateBps).toBe(1200);
    expect(pastResolved.source).toBe('hsn_rule');

    const newResolved = resolveEffectiveGstRate({
      voucherDateIso: '2026-05-01',
      hsnCodeOverride: '6203',
      rateRules: customRules,
    });
    expect(newResolved.gstRateBps).toBe(500);
  });

  it('follows priority Item -> Ledger -> HSN -> Company Default', () => {
    const item: StockItemRecord = {
      id: 'item-1',
      name: 'Gold Coin',
      nameKey: 'goldcoin',
      stockGroupId: 'sg-1',
      unitId: 'u-1',
      hsnCode: '7113',
      gstRateBps: 300,
      openingQtyMilli: 0,
      openingRatePaise: 0,
      openingValuePaise: 0,
      isDeleted: false,
      createdAt: '2026-04-01T00:00:00.000Z',
      updatedAt: '2026-04-01T00:00:00.000Z',
    };
    const salesLedger = makeLedger('led-sales', 'Sales 18%', DEFAULT_GROUP_IDS.SALES_ACCOUNTS, {
      gstRateBps: 1800,
      hsnCode: '9983',
    });

    const fromItem = resolveEffectiveGstRate({
      voucherDateIso: '2026-05-01',
      stockItem: item,
      ledger: salesLedger,
      rateRules: [],
      companyDefaultRateBps: 500,
    });
    expect(fromItem.gstRateBps).toBe(300);
    expect(fromItem.source).toBe('item_field');

    const fromLedger = resolveEffectiveGstRate({
      voucherDateIso: '2026-05-01',
      ledger: salesLedger,
      rateRules: [],
      companyDefaultRateBps: 500,
    });
    expect(fromLedger.gstRateBps).toBe(1800);
    expect(fromLedger.source).toBe('ledger_field');

    const fromDefault = resolveEffectiveGstRate({
      voucherDateIso: '2026-05-01',
      rateRules: [],
      companyDefaultRateBps: 500,
    });
    expect(fromDefault.gstRateBps).toBe(500);
    expect(fromDefault.source).toBe('company_default');
  });

  it('switches Intra-State CGST+SGST <-> Inter-State IGST when POS/party state changes', () => {
    const company = makeCompany({ state: 'Maharashtra', gstin: '27ABCDE1234F1Z0' });
    const mhParty = makeLedger('p-mh', 'Pune Buyer', DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, {
      party: { state: 'Maharashtra', gstin: '27ABCDE1234F1Z0', gstRegistrationType: 'Regular' },
    });
    const dlParty = makeLedger('p-dl', 'Delhi Buyer', DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, {
      party: { state: 'Delhi', gstin: '07ABCDE1234F1Z2', gstRegistrationType: 'Regular' },
    });

    const intra = calculateInvoiceGst({
      company,
      voucherTypeCode: 'SALES',
      voucherDateIso: '2026-05-10',
      partyLedger: mhParty,
      lines: [{ taxablePaise: 100_000, gstRateBpsOverride: 1800 }],
      rateRules,
      applyRoundOff: false,
    });
    expect(intra.supplyType).toBe('intra');
    expect(intra.totalCgstPaise).toBe(9_000);
    expect(intra.totalSgstPaise).toBe(9_000);
    expect(intra.totalIgstPaise).toBe(0);
    expect(intra.grandTotalPaise).toBe(118_000);

    const inter = calculateInvoiceGst({
      company,
      voucherTypeCode: 'SALES',
      voucherDateIso: '2026-05-10',
      partyLedger: dlParty,
      lines: [{ taxablePaise: 100_000, gstRateBpsOverride: 1800 }],
      rateRules,
      applyRoundOff: false,
    });
    expect(inter.supplyType).toBe('inter');
    expect(inter.totalCgstPaise).toBe(0);
    expect(inter.totalSgstPaise).toBe(0);
    expect(inter.totalIgstPaise).toBe(18_000);
    expect(inter.grandTotalPaise).toBe(118_000);

    expect(resolvePlaceOfSupply({ partyLedger: dlParty, companyState: 'Maharashtra' })).toBe(
      'Delhi'
    );
  });

  it('handles invoice vs line rounding policy and ₹1 Round-Off', () => {
    const company = makeCompany({ state: 'Maharashtra' });
    const lineRounded = calculateInvoiceGst({
      company,
      voucherTypeCode: 'SALES',
      voucherDateIso: '2026-05-10',
      explicitPlaceOfSupply: 'Maharashtra',
      roundingPolicy: 'line',
      applyRoundOff: true,
      lines: [
        { taxablePaise: 1020, gstRateBpsOverride: 500 },
        { taxablePaise: 1020, gstRateBpsOverride: 500 },
      ],
      rateRules,
    });
    const invoiceRounded = calculateInvoiceGst({
      company,
      voucherTypeCode: 'SALES',
      voucherDateIso: '2026-05-10',
      explicitPlaceOfSupply: 'Maharashtra',
      roundingPolicy: 'invoice',
      applyRoundOff: true,
      lines: [
        { taxablePaise: 1020, gstRateBpsOverride: 500 },
        { taxablePaise: 1020, gstRateBpsOverride: 500 },
      ],
      rateRules,
    });

    expect(lineRounded.totalCgstPaise).toBe(52);
    expect(invoiceRounded.totalCgstPaise).toBe(51);
    expect(invoiceRounded.grandTotalPaise % 100).toBe(0);
    expect(
      invoiceRounded.totalTaxablePaise +
        invoiceRounded.totalCgstPaise +
        invoiceRounded.totalSgstPaise +
        invoiceRounded.roundOffPaise
    ).toBe(invoiceRounded.grandTotalPaise);
  });

  it('collects zero outward GST for Composition dealers while allowing RCM purchase tax', () => {
    const compCompany = makeCompany({ gstRegistrationType: 'Composition' });
    const compSale = calculateInvoiceGst({
      company: compCompany,
      voucherTypeCode: 'SALES',
      voucherDateIso: '2026-05-10',
      explicitPlaceOfSupply: 'Maharashtra',
      lines: [{ taxablePaise: 50_000, gstRateBpsOverride: 1800 }],
      rateRules,
      applyRoundOff: false,
    });
    expect(compSale.taxCollected).toBe(false);
    expect(compSale.totalCgstPaise + compSale.totalSgstPaise + compSale.totalIgstPaise).toBe(0);
    expect(compSale.grandTotalPaise).toBe(50_000);

    const regCompany = makeCompany({ gstRegistrationType: 'Regular' });
    const rcmPurchase = calculateInvoiceGst({
      company: regCompany,
      voucherTypeCode: 'PURCHASE',
      voucherDateIso: '2026-05-10',
      explicitPlaceOfSupply: 'Maharashtra',
      isReverseCharge: true,
      lines: [{ taxablePaise: 100_000, gstRateBpsOverride: 500 }],
      rateRules,
      applyRoundOff: false,
    });
    expect(rcmPurchase.isReverseCharge).toBe(true);
    expect(rcmPurchase.taxCollected).toBe(true);
    expect(rcmPurchase.totalCgstPaise).toBe(2_500);
    expect(rcmPurchase.totalSgstPaise).toBe(2_500);
  });
});

describe('Phase 7 GST Summary, GSTR-1 & GSTR-3B Reports', () => {
  it('reconciles Net GST Liability with Duties & Taxes ledgers and detects GSTIN warnings', () => {
    const company = makeCompany();
    const groups = createDefaultGroups('2026-04-01T00:00:00.000Z');
    const vTypes = createDefaultVoucherTypes();
    const salesVt = vTypes.find((v) => v.code === 'SALES');
    const purchaseVt = vTypes.find((v) => v.code === 'PURCHASE');
    if (!salesVt || !purchaseVt) throw new Error('Missing default Sales/Purchase voucher types');

    const partyB2b = makeLedger('p-b2b', 'Reliance Retail', DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, {
      party: { gstin: '07ABCDE1234F1Z2', state: 'Delhi', gstRegistrationType: 'Regular' },
    });
    const partyBad = makeLedger('p-bad', 'Shady Reg Buyer', DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, {
      party: { gstin: '27ABCDE1234F1Z5', state: 'Maharashtra', gstRegistrationType: 'Regular' },
    });
    const outIgst = makeLedger('l-igst-out', 'Output IGST', DEFAULT_GROUP_IDS.DUTIES_TAXES, {
      taxLedgerRole: 'igst_output',
      openingBalanceSide: 'Cr',
    });
    const inCgst = makeLedger('l-cgst-in', 'Input CGST', DEFAULT_GROUP_IDS.DUTIES_TAXES, {
      taxLedgerRole: 'cgst_input',
    });
    const inSgst = makeLedger('l-sgst-in', 'Input SGST', DEFAULT_GROUP_IDS.DUTIES_TAXES, {
      taxLedgerRole: 'sgst_input',
    });
    const salesLed = makeLedger('l-sales', 'Sales A/c', DEFAULT_GROUP_IDS.SALES_ACCOUNTS);
    const purLed = makeLedger('l-pur', 'Purchase A/c', DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS);
    const ledgers = [partyB2b, partyBad, outIgst, inCgst, inSgst, salesLed, purLed];

    const v1: VoucherRecord = {
      id: 'v-1',
      voucherTypeId: salesVt.id,
      voucherNumber: 'SL/26-27/0001',
      dateIso: '2026-05-01',
      financialYearId: 'fy-1',
      narration: 'B2B inter sale',
      placeOfSupply: 'Delhi',
      isReverseCharge: false,
      companyGstTypeSnapshot: 'Regular',
      status: 'posted',
      isDeleted: false,
      createdAt: '2026-05-01T00:00:00.000Z',
      updatedAt: '2026-05-01T00:00:00.000Z',
    };
    const v2: VoucherRecord = {
      id: 'v-2',
      voucherTypeId: purchaseVt.id,
      voucherNumber: 'PU/26-27/0001',
      dateIso: '2026-05-02',
      financialYearId: 'fy-1',
      narration: 'Local purchase',
      placeOfSupply: 'Maharashtra',
      isReverseCharge: false,
      companyGstTypeSnapshot: 'Regular',
      status: 'posted',
      isDeleted: false,
      createdAt: '2026-05-02T00:00:00.000Z',
      updatedAt: '2026-05-02T00:00:00.000Z',
    };
    const v3: VoucherRecord = {
      id: 'v-3',
      voucherTypeId: salesVt.id,
      voucherNumber: 'SL/26-27/0002',
      dateIso: '2026-05-03',
      financialYearId: 'fy-1',
      narration: 'Bad GSTIN B2B',
      placeOfSupply: 'Maharashtra',
      isReverseCharge: false,
      companyGstTypeSnapshot: 'Regular',
      status: 'posted',
      isDeleted: false,
      createdAt: '2026-05-03T00:00:00.000Z',
      updatedAt: '2026-05-03T00:00:00.000Z',
    };

    const entries: VoucherEntryRecord[] = [
      {
        id: 'e1',
        voucherId: 'v-1',
        ledgerId: 'p-b2b',
        amountPaise: 118_000,
        side: 'Dr',
        sequence: 0,
      },
      {
        id: 'e2',
        voucherId: 'v-1',
        ledgerId: 'l-sales',
        amountPaise: 100_000,
        side: 'Cr',
        sequence: 1,
      },
      {
        id: 'e3',
        voucherId: 'v-1',
        ledgerId: 'l-igst-out',
        amountPaise: 18_000,
        side: 'Cr',
        sequence: 2,
      },

      {
        id: 'e4',
        voucherId: 'v-2',
        ledgerId: 'l-pur',
        amountPaise: 50_000,
        side: 'Dr',
        sequence: 0,
      },
      {
        id: 'e5',
        voucherId: 'v-2',
        ledgerId: 'l-cgst-in',
        amountPaise: 4_500,
        side: 'Dr',
        sequence: 1,
      },
      {
        id: 'e6',
        voucherId: 'v-2',
        ledgerId: 'l-sgst-in',
        amountPaise: 4_500,
        side: 'Dr',
        sequence: 2,
      },
      {
        id: 'e7',
        voucherId: 'v-2',
        ledgerId: 'p-bad',
        amountPaise: 59_000,
        side: 'Cr',
        sequence: 3,
      },
    ];

    const gstLines: VoucherGstLineRecord[] = [
      {
        id: 'gl-1',
        voucherId: 'v-1',
        supplyDirection: 'output',
        partyLedgerId: 'p-b2b',
        partyGstin: '07ABCDE1234F1Z2',
        partyRegistrationType: 'Regular',
        placeOfSupply: 'Delhi',
        supplyType: 'inter',
        isReverseCharge: false,
        hsnCode: '8471',
        gstRateBps: 1800,
        cessRateBps: 0,
        taxablePaise: 100_000,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 18_000,
        cessPaise: 0,
        roundOffPaise: 0,
        sequence: 0,
      },
      {
        id: 'gl-2',
        voucherId: 'v-2',
        supplyDirection: 'input',
        partyLedgerId: 'p-bad',
        partyRegistrationType: 'Regular',
        placeOfSupply: 'Maharashtra',
        supplyType: 'intra',
        isReverseCharge: false,
        hsnCode: '8471',
        gstRateBps: 1800,
        cessRateBps: 0,
        taxablePaise: 50_000,
        cgstPaise: 4_500,
        sgstPaise: 4_500,
        igstPaise: 0,
        cessPaise: 0,
        roundOffPaise: 0,
        sequence: 0,
      },
      {
        id: 'gl-3',
        voucherId: 'v-3',
        supplyDirection: 'output',
        partyLedgerId: 'p-bad',
        partyGstin: '27ABCDE1234F1Z5',
        partyRegistrationType: 'Regular',
        placeOfSupply: 'Maharashtra',
        supplyType: 'intra',
        isReverseCharge: false,
        hsnCode: '8471',
        gstRateBps: 1800,
        cessRateBps: 0,
        taxablePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        cessPaise: 0,
        roundOffPaise: 0,
        sequence: 0,
      },
    ];

    const balancesByLedgerId = computeAllLedgerBalances(ledgers, entries, [v1, v2, v3], groups, {
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });

    const gstSummary = buildGstSummaryReport({
      company,
      vouchers: [v1, v2, v3],
      voucherTypes: vTypes,
      gstLines,
      ledgers,
      balancesByLedgerId,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });
    expect(gstSummary.outputTax.igstPaise).toBe(18_000);
    expect(gstSummary.inputItc.totalPaise).toBe(9_000);
    expect(gstSummary.netPayable.totalPaise).toBe(9_000);
    expect(gstSummary.ledgerReconciliation.totalNetLedgerPaise).toBe(9_000);

    const gstr1 = buildGstr1SummaryReport({
      vouchers: [v1, v2, v3],
      voucherTypes: vTypes,
      gstLines,
      ledgers,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });
    expect(gstr1.b2b.length).toBe(1);
    expect(gstr1.hsnSummary[0]?.hsnCode).toBe('8471');
    expect(gstr1.warnings).toHaveLength(1);
    expect(gstr1.warnings[0]?.code).toBe('INVALID_GSTIN');

    const gstr3b = buildGstr3bSummaryReport({
      company,
      vouchers: [v1, v2, v3],
      voucherTypes: vTypes,
      gstLines,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });
    expect(gstr3b.outwardTaxable31a.igstPaise).toBe(18_000);
    expect(gstr3b.eligibleItc4a.cgstPaise).toBe(4_500);
    expect(gstr3b.netTaxPayable.totalPaise).toBe(9_000);
  });
});

describe('Phase 7 TDS Deduction Engine & Reports', () => {
  const natures = createDefaultTdsNatures('2026-04-01T00:00:00.000Z');
  const sec194C = natures.find((n) => n.section === '194C');
  if (!sec194C) throw new Error('Missing seeded 194C TDS nature');

  it('respects single & annual thresholds and switches to 20% when PAN is missing/invalid', () => {
    const indWithPan = makeLedger('p-1', 'Ramesh Contractor', DEFAULT_GROUP_IDS.SUNDRY_CREDITORS, {
      tdsDeductible: true,
      party: { pan: 'ABCDE1234F', tdsDeducteeCategory: 'ind_huf' },
    });
    const noPanParty = makeLedger('p-2', 'No PAN Contractor', DEFAULT_GROUP_IDS.SUNDRY_CREDITORS, {
      tdsDeductible: true,
      party: { tdsDeducteeCategory: 'ind_huf' },
    });

    const below = computeTdsDeduction({
      nature: sec194C,
      partyLedger: indWithPan,
      grossAmountPaise: 2_500_000,
    });
    expect(below.thresholdCrossed).toBe(false);
    expect(below.tdsAmountPaise).toBe(0);

    const above = computeTdsDeduction({
      nature: sec194C,
      partyLedger: indWithPan,
      grossAmountPaise: 4_000_000,
    });
    expect(above.thresholdCrossed).toBe(true);
    expect(above.withoutPan).toBe(false);
    expect(above.appliedRateBps).toBe(100);
    expect(above.tdsAmountPaise).toBe(40_000);
    expect(above.netPayablePaise).toBe(3_960_000);

    const annualCrossed = computeTdsDeduction({
      nature: sec194C,
      partyLedger: indWithPan,
      grossAmountPaise: 2_500_000,
      priorFyGrossForPartyPaise: 8_000_000,
    });
    expect(annualCrossed.thresholdCrossed).toBe(true);
    expect(annualCrossed.tdsAmountPaise).toBe(25_000);

    const noPan = computeTdsDeduction({
      nature: sec194C,
      partyLedger: noPanParty,
      grossAmountPaise: 4_000_000,
    });
    expect(noPan.withoutPan).toBe(true);
    expect(noPan.appliedRateBps).toBe(2000);
    expect(noPan.tdsAmountPaise).toBe(800_000);
  });

  it('picks effective-from TDS nature rule on voucher date & summarizes section/party reports', () => {
    const oldNature: TdsNatureRecord = {
      ...sec194C,
      id: 'tds-old',
      rateIndHufBps: 200,
      effectiveFromIso: '2024-04-01',
    };
    const newerNature: TdsNatureRecord = {
      ...sec194C,
      effectiveFromIso: '2026-04-01',
    };
    const resolved = resolveEffectiveTdsNature({
      natureId: newerNature.id,
      voucherDateIso: '2025-05-01',
      natures: [oldNature, newerNature],
    });
    expect(resolved?.id).toBe('tds-old');

    const groups = createDefaultGroups('2026-04-01T00:00:00.000Z');
    const tdsPayable = makeLedger('l-tds', 'TDS Payable', DEFAULT_GROUP_IDS.DUTIES_TAXES, {
      taxLedgerRole: 'tds_payable',
      openingBalanceSide: 'Cr',
    });
    const vendor = makeLedger('p-v', 'Tech Consultant', DEFAULT_GROUP_IDS.SUNDRY_CREDITORS, {
      party: { pan: 'ABCDE1234F', tdsDeducteeCategory: 'ind_huf' },
    });
    const cash = makeLedger('l-cash', 'Cash', DEFAULT_GROUP_IDS.CASH_IN_HAND);

    const voucher: VoucherRecord = {
      id: 'v-tds-1',
      voucherTypeId: 'vt_pay',
      voucherNumber: 'PY/26-27/0001',
      dateIso: '2026-05-15',
      financialYearId: 'fy-1',
      narration: 'Consultant fee',
      status: 'posted',
      isDeleted: false,
      createdAt: '2026-05-15T00:00:00.000Z',
      updatedAt: '2026-05-15T00:00:00.000Z',
    };
    const entries: VoucherEntryRecord[] = [
      {
        id: 'te1',
        voucherId: 'v-tds-1',
        ledgerId: 'p-v',
        amountPaise: 5_000_000,
        side: 'Dr',
        sequence: 0,
      },
      {
        id: 'te2',
        voucherId: 'v-tds-1',
        ledgerId: 'l-cash',
        amountPaise: 4_500_000,
        side: 'Cr',
        sequence: 1,
      },
      {
        id: 'te3',
        voucherId: 'v-tds-1',
        ledgerId: 'l-tds',
        amountPaise: 500_000,
        side: 'Cr',
        sequence: 2,
      },
    ];
    const tdsEntry: TdsEntryRecord = {
      id: 'tdse-1',
      voucherId: 'v-tds-1',
      dateIso: '2026-05-15',
      partyLedgerId: 'p-v',
      tdsNatureId: sec194C.id,
      section: '194J',
      grossAmountPaise: 5_000_000,
      tdsRateBps: 1000,
      tdsAmountPaise: 500_000,
      withoutPan: false,
    };

    const priorBase = computePriorFyTdsBaseForParty({
      partyLedgerId: 'p-v',
      tdsNatureSection: '194J',
      fyStartIso: '2026-04-01',
      fyEndIso: '2027-03-31',
      existingEntries: [tdsEntry],
      activeVouchers: [voucher],
    });
    expect(priorBase).toBe(5_000_000);

    const balancesByLedgerId = computeAllLedgerBalances(
      [tdsPayable, vendor, cash],
      entries,
      [voucher],
      groups
    );
    const summary = buildTdsReportsSummary({
      tdsEntries: [tdsEntry],
      tdsNatures: natures,
      ledgers: [tdsPayable, vendor, cash],
      vouchers: [voucher],
      balancesByLedgerId,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });

    expect(summary.totalTdsDeductedPaise).toBe(500_000);
    expect(summary.tdsPayableLedgerBalancePaise).toBe(500_000);
    expect(summary.sectionSummary[0]?.section).toBe('194J');
    expect(summary.partySummary[0]?.partyName).toBe('Tech Consultant');
  });
});
