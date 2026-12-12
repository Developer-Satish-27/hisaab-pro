import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeAllLedgerBalances } from '../../accounting/balances';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { buildGstSummaryReport, calculateInvoiceGst } from '../../accounting/gst';
import { buildTdsReportsSummary, computeTdsDeduction } from '../../accounting/tds';
import { closeAllDatabases } from '../db/dbManager';
import {
  createCompany,
  createGstRateRule,
  createHsnSacCode,
  createLedger,
  createStandardTaxLedgers,
  createVoucher,
  getCompanyTaxSettings,
  listGstRateRules,
  listGroups,
  listHsnSacCodes,
  listLedgers,
  listTdsEntries,
  listTdsNatures,
  listVoucherGstLines,
  listVoucherTypes,
  loadReportRawVouchers,
  saveCompanyTaxSettings,
  saveTdsNature,
  softDeleteGstRateRule,
  softDeleteHsnSacCode,
  softDeleteTdsNature,
} from './index';

async function resetAllIndexedDbs() {
  closeAllDatabases();
  const dbs = await window.indexedDB.databases();
  for (const info of dbs) {
    if (info.name) {
      await Dexie.delete(info.name);
    }
  }
}

describe('Phase 7 Tax Repository, Migration & End-to-End Reconciliation', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
  });

  it('migrates v5 company DB to v6 cleanly and seeds editable HSN/GST/TDS masters', async () => {
    const oldDbName = 'company_legacy_v5_test';
    const legacy = new Dexie(oldDbName);
    legacy.version(5).stores({
      companies: 'id, nameKey',
      financialYears: 'id, startIso, endIso, isActive',
      groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
      ledgers: 'id, nameKey, groupId, isSystem, isDeleted, importBatchId',
      voucherTypes: 'id, code, nameKey, isReserved',
      voucherCounters: 'id, [voucherTypeId+financialYearId]',
      vouchers:
        'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status, isDeleted, importBatchId',
      voucherEntries: 'id, voucherId, ledgerId, side, bankDateIso',
      billRefs: 'id, ledgerId, voucherId, refName, type, importBatchId',
      units: 'id, nameKey, symbol, isDeleted',
      stockGroups: 'id, nameKey, parentId, isDeleted',
      godowns: 'id, nameKey, isDefault, isDeleted',
      stockItems: 'id, nameKey, stockGroupId, unitId, isDeleted, importBatchId',
      stockLines: 'id, voucherId, stockItemId, godownId, direction',
      auditLog: 'id, entityType, entityId, action, timestamp',
      importBatches: 'id, kind, status, createdAt',
      settings: 'key',
    });
    await legacy.open();
    legacy.close();

    const hsn = await listHsnSacCodes(oldDbName);
    const rates = await listGstRateRules(oldDbName);
    const tds = await listTdsNatures(oldDbName);
    expect(hsn.length).toBeGreaterThanOrEqual(5);
    expect(rates.length).toBeGreaterThanOrEqual(4);
    expect(tds.length).toBeGreaterThanOrEqual(4);
  });

  it('creates consent-driven tax ledgers idempotently and updates HSN/Rate/TDS & Settings', async () => {
    const company = await createCompany({
      name: 'Compliance Traders',
      address: 'Pune',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      gstin: '27ABCDE1234F1Z0',
      gstRegistrationType: 'Regular',
      currencySymbol: '₹',
      features: {
        enableGst: true,
        enableInventory: false,
        enableGodowns: false,
        enableBillWise: true,
        enableTds: true,
      },
    });

    // Initially only default starter ledgers (Cash & P&L) exist until user consents
    const initialLedgers = await listLedgers(company.dbName);
    expect(initialLedgers).toHaveLength(2);

    const firstPass = await createStandardTaxLedgers(company.dbName, { includeTds: true });
    expect(firstPass.created.length).toBe(10);

    const secondPass = await createStandardTaxLedgers(company.dbName, { includeTds: true });
    expect(secondPass.created).toHaveLength(0);
    expect(secondPass.existing.length).toBe(10);

    const hsn = await createHsnSacCode(company.dbName, {
      code: '8528',
      kind: 'HSN',
      description: 'Monitors & Projectors',
    });
    expect(hsn.code).toBe('8528');
    await softDeleteHsnSacCode(company.dbName, hsn.id);
    expect((await listHsnSacCodes(company.dbName)).some((x) => x.id === hsn.id)).toBe(false);

    const rule = await createGstRateRule(company.dbName, {
      label: 'Custom 5% Slab',
      scope: 'default',
      gstRateBps: 500,
      cessRateBps: 0,
      effectiveFromIso: '2026-06-01',
    });
    expect((await listGstRateRules(company.dbName)).some((r) => r.id === rule.id)).toBe(true);
    await softDeleteGstRateRule(company.dbName, rule.id);
    expect((await listGstRateRules(company.dbName)).some((r) => r.id === rule.id)).toBe(false);

    const nature = await saveTdsNature(company.dbName, {
      section: '194Q',
      name: 'Purchase of Goods',
      rateIndHufBps: 10,
      rateOthersBps: 10,
      noPanRateBps: 500,
      singleThresholdPaise: 0,
      annualThresholdPaise: 500_000_000,
      effectiveFromIso: '2026-04-01',
    });
    expect((await listTdsNatures(company.dbName)).some((n) => n.id === nature.id)).toBe(true);
    await softDeleteTdsNature(company.dbName, nature.id);
    expect((await listTdsNatures(company.dbName)).some((n) => n.id === nature.id)).toBe(false);

    const savedSettings = await saveCompanyTaxSettings(company.dbName, {
      roundingPolicy: 'line',
      defaultRateBps: 1200,
    });
    expect(savedSettings.roundingPolicy).toBe('line');
    expect((await getCompanyTaxSettings(company.dbName)).defaultRateBps).toBe(1200);
  });

  it('persists GST Sales & Payment+TDS vouchers and reconciles Net Liability and TDS Payable with ledger balances', async () => {
    const company = await createCompany({
      name: 'Full Cycle GST Co',
      address: 'Mumbai',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      gstin: '27ABCDE1234F1Z0',
      gstRegistrationType: 'Regular',
      currencySymbol: '₹',
      features: {
        enableGst: true,
        enableInventory: false,
        enableGodowns: false,
        enableBillWise: true,
        enableTds: true,
      },
    });

    await createStandardTaxLedgers(company.dbName, { includeTds: true });

    const salesLedger = await createLedger(company.dbName, {
      name: 'Sales A/c',
      groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Cr',
      isBillWise: false,
      hsnCode: '9983',
      gstRateBps: 1800,
    });
    const party = await createLedger(company.dbName, {
      name: 'Delhi Buyer Co',
      groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: true,
      party: {
        gstin: '07ABCDE1234F1Z2',
        gstRegistrationType: 'Regular',
        state: 'Delhi',
        pan: 'ABCDE1234F',
        tdsDeducteeCategory: 'others',
      },
    });
    const contractor = await createLedger(company.dbName, {
      name: 'Vendor Logistics',
      groupId: DEFAULT_GROUP_IDS.SUNDRY_CREDITORS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Cr',
      isBillWise: true,
      tdsDeductible: true,
      party: {
        pan: 'ABCDE1234F',
        tdsDeducteeCategory: 'ind_huf',
      },
    });

    const ledgers = await listLedgers(company.dbName);
    const outIgst = ledgers.find((l) => l.taxLedgerRole === 'igst_output');
    const tdsPayable = ledgers.find((l) => l.taxLedgerRole === 'tds_payable');
    const cash = ledgers.find((l) => l.name === 'Cash');
    if (!outIgst || !tdsPayable || !cash) throw new Error('Missing tax/cash ledgers');
    const rateRules = await listGstRateRules(company.dbName);

    const calc = calculateInvoiceGst({
      company,
      voucherTypeCode: 'SALES',
      voucherDateIso: '2026-05-10',
      partyLedger: party,
      lines: [{ taxablePaise: 100_000, ledger: salesLedger }],
      rateRules,
      applyRoundOff: false,
    });
    expect(calc.supplyType).toBe('inter');
    expect(calc.totalIgstPaise).toBe(18_000);

    await createVoucher(company.dbName, {
      voucherTypeCode: 'SALES',
      dateIso: '2026-05-10',
      narration: 'GST Inter-state supply',
      placeOfSupply: calc.placeOfSupply,
      isReverseCharge: false,
      companyGstTypeSnapshot: 'Regular',
      entries: [
        { ledgerId: party.id, side: 'Dr', amountPaise: calc.grandTotalPaise },
        { ledgerId: salesLedger.id, side: 'Cr', amountPaise: calc.totalTaxablePaise },
        { ledgerId: outIgst.id, side: 'Cr', amountPaise: calc.totalIgstPaise },
      ],
      gstLines: calc.lines.map((l) => ({
        supplyDirection: 'output',
        partyLedgerId: party.id,
        partyGstin: party.party?.gstin,
        partyRegistrationType: calc.partyRegistrationType,
        placeOfSupply: calc.placeOfSupply,
        supplyType: calc.supplyType,
        isReverseCharge: false,
        hsnCode: l.hsnCode ?? '9983',
        gstRateBps: l.gstRateBps,
        cessRateBps: l.cessRateBps,
        taxablePaise: l.taxablePaise,
        cgstPaise: l.cgstPaise,
        sgstPaise: l.sgstPaise,
        igstPaise: l.igstPaise,
        cessPaise: l.cessPaise,
        roundOffPaise: 0,
      })),
    });

    const natures = await listTdsNatures(company.dbName);
    const sec194c = natures.find((n) => n.section === '194C');
    if (!sec194c) throw new Error('Missing 194C TDS nature');
    const tdsCalc = computeTdsDeduction({
      nature: sec194c,
      partyLedger: contractor,
      grossAmountPaise: 5_000_000,
    });
    expect(tdsCalc.tdsAmountPaise).toBe(50_000);

    await createVoucher(company.dbName, {
      voucherTypeCode: 'PAYMENT',
      dateIso: '2026-05-12',
      narration: 'Payment with 194C TDS',
      entries: [
        { ledgerId: contractor.id, side: 'Dr', amountPaise: 5_000_000 },
        { ledgerId: cash.id, side: 'Cr', amountPaise: tdsCalc.netPayablePaise },
        { ledgerId: tdsPayable.id, side: 'Cr', amountPaise: tdsCalc.tdsAmountPaise },
      ],
      tdsEntry: {
        partyLedgerId: contractor.id,
        tdsNatureId: sec194c.id,
        section: sec194c.section,
        grossAmountPaise: tdsCalc.grossAmountPaise,
        tdsRateBps: tdsCalc.appliedRateBps,
        tdsAmountPaise: tdsCalc.tdsAmountPaise,
        withoutPan: tdsCalc.withoutPan,
      },
    });

    const [groups, allLedgers, vTypes, rawVouchers, gstLines, tdsEntries] = await Promise.all([
      listGroups(company.dbName),
      listLedgers(company.dbName),
      listVoucherTypes(company.dbName),
      loadReportRawVouchers(company.dbName),
      listVoucherGstLines(company.dbName),
      listTdsEntries(company.dbName),
    ]);

    const balancesByLedgerId = computeAllLedgerBalances(
      allLedgers,
      rawVouchers.entries,
      rawVouchers.vouchers,
      groups
    );

    const gstSummary = buildGstSummaryReport({
      company,
      vouchers: rawVouchers.vouchers,
      voucherTypes: vTypes,
      gstLines,
      ledgers: allLedgers,
      balancesByLedgerId,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });
    expect(gstSummary.netPayable.totalPaise).toBe(18_000);
    expect(gstSummary.ledgerReconciliation.totalNetLedgerPaise).toBe(18_000);

    const tdsSummary = buildTdsReportsSummary({
      tdsEntries,
      tdsNatures: natures,
      ledgers: allLedgers,
      vouchers: rawVouchers.vouchers,
      balancesByLedgerId,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
    });
    expect(tdsSummary.totalTdsDeductedPaise).toBe(50_000);
    expect(tdsSummary.tdsPayableLedgerBalancePaise).toBe(50_000);
  });
});
