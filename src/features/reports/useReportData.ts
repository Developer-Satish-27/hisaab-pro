import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type {
  BillRefRecord,
  FinancialYearRecord,
  GodownRecord,
  GroupRecord,
  GstRateRuleRecord,
  GstRoundingPolicy,
  HsnSacRecord,
  LedgerRecord,
  StockGroupRecord,
  StockItemRecord,
  StockLineRecord,
  StockValuationMethod,
  TdsEntryRecord,
  TdsNatureRecord,
  UnitRecord,
  VoucherEntryRecord,
  VoucherGstLineRecord,
  VoucherRecord,
  VoucherTypeRecord,
} from '../../accounting/types';
import { DEFAULT_AGEING_BOUNDARIES } from '../../accounting/bills';
import { scopeDatasetToFinancialYear } from '../../accounting/yearEnd';
import { isDateInRange, todayIso, type IsoDate } from '../../core/dates';
import {
  getAgeingBuckets,
  listGroups,
  listLedgers,
  loadReportRawVouchers,
} from '../../data/repositories';
import { useCompany } from '../company/useCompany';
import type { ExcelMeta } from '../import-export/excelExport';

export function useReportData() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeCompany, loading: companyLoading, openWizard } = useCompany();

  const [loading, setLoading] = useState(true);
  const [fys, setFys] = useState<FinancialYearRecord[]>([]);
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [ledgers, setLedgers] = useState<LedgerRecord[]>([]);
  const [voucherTypes, setVoucherTypes] = useState<VoucherTypeRecord[]>([]);
  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  const [entries, setEntries] = useState<VoucherEntryRecord[]>([]);
  const [billRefs, setBillRefs] = useState<BillRefRecord[]>([]);
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [stockGroups, setStockGroups] = useState<StockGroupRecord[]>([]);
  const [godowns, setGodowns] = useState<GodownRecord[]>([]);
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [stockLines, setStockLines] = useState<StockLineRecord[]>([]);
  const [valuationMethod, setValuationMethod] = useState<StockValuationMethod>('weighted_average');
  const [hsnSac, setHsnSac] = useState<HsnSacRecord[]>([]);
  const [gstRates, setGstRates] = useState<GstRateRuleRecord[]>([]);
  const [voucherGstLines, setVoucherGstLines] = useState<VoucherGstLineRecord[]>([]);
  const [tdsNatures, setTdsNatures] = useState<TdsNatureRecord[]>([]);
  const [tdsEntries, setTdsEntries] = useState<TdsEntryRecord[]>([]);
  const [gstRoundingPolicy, setGstRoundingPolicy] = useState<GstRoundingPolicy>('invoice');
  const [gstDefaultRateBps, setGstDefaultRateBps] = useState(1800);
  const [defaultInvoiceBankLedgerId, setDefaultInvoiceBankLedgerId] = useState<string | undefined>(
    undefined
  );
  const [ageingBoundaries, setAgeingBoundaries] = useState<number[]>([
    ...DEFAULT_AGEING_BOUNDARIES,
  ]);

  const fromParam = searchParams.get('from');
  const toParam = searchParams.get('to');
  const [fromDateIso, setFromDateIso] = useState<IsoDate>(() => fromParam ?? '');
  const [toDateIso, setToDateIso] = useState<IsoDate>(() => toParam ?? '');

  const loadData = useCallback(async () => {
    if (!activeCompany) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [gList, lList, raw, buckets] = await Promise.all([
        listGroups(activeCompany.dbName),
        listLedgers(activeCompany.dbName),
        loadReportRawVouchers(activeCompany.dbName),
        getAgeingBuckets(activeCompany.dbName),
      ]);
      setGroups(gList);
      setLedgers(lList);
      setFys(raw.financialYears);
      setVoucherTypes(raw.voucherTypes);
      setVouchers(raw.vouchers);
      setEntries(raw.entries);
      setBillRefs(raw.billRefs);
      setUnits(raw.units);
      setStockGroups(raw.stockGroups);
      setGodowns(raw.godowns);
      setStockItems(raw.stockItems);
      setStockLines(raw.stockLines);
      setValuationMethod(raw.valuationMethod);
      setHsnSac(raw.hsnSac);
      setGstRates(raw.gstRates);
      setVoucherGstLines(raw.voucherGstLines);
      setTdsNatures(raw.tdsNatures);
      setTdsEntries(raw.tdsEntries);
      setGstRoundingPolicy(raw.gstRoundingPolicy);
      setGstDefaultRateBps(raw.gstDefaultRateBps);
      setDefaultInvoiceBankLedgerId(raw.defaultInvoiceBankLedgerId);
      setAgeingBoundaries(buckets);

      const activeFy = raw.financialYears.find((f) => f.isActive) ?? raw.financialYears[0];
      if (!fromParam) {
        setFromDateIso(activeFy?.startIso || activeCompany.fyStartIso);
      }
      if (!toParam) {
        setToDateIso(activeFy?.endIso || todayIso());
      }
    } finally {
      setLoading(false);
    }
  }, [activeCompany, fromParam, toParam]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeFy = useMemo(() => fys.find((f) => f.isActive) ?? fys[0] ?? null, [fys]);

  const viewedFy = useMemo(() => {
    if (fromDateIso) {
      const matched = fys.find((f) => isDateInRange(fromDateIso, f.startIso, f.endIso));
      if (matched) return matched;
    }
    return activeFy;
  }, [activeFy, fromDateIso, fys]);

  const scopedData = useMemo(
    () =>
      scopeDatasetToFinancialYear({
        targetFy: viewedFy,
        ledgers,
        vouchers,
        stockItems,
      }),
    [ledgers, stockItems, viewedFy, vouchers]
  );

  const setDateRange = useCallback(
    (nextFrom: IsoDate, nextTo: IsoDate) => {
      setFromDateIso(nextFrom);
      setToDateIso(nextTo);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('from', nextFrom);
      nextParams.set('to', nextTo);
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const buildExcelMeta = useCallback(
    (reportTitle: string): ExcelMeta => ({
      companyName: activeCompany?.name ?? 'HisaabPro',
      reportTitle,
      fromDateIso: fromDateIso || activeCompany?.fyStartIso || todayIso(),
      toDateIso: toDateIso || todayIso(),
      labels: {
        period: t('financialReports.periodLabel'),
        particulars: t('financialReports.colParticulars'),
        opening: t('financialReports.colOpening'),
        debit: t('financialReports.colDebit'),
        credit: t('financialReports.colCredit'),
        closing: t('financialReports.colClosing'),
        liabilities: t('financialReports.balanceSheet.liabilities'),
        assets: t('financialReports.balanceSheet.assets'),
        amount: t('financialReports.colAmount'),
        grossProfit: t('financialReports.profitLoss.grossProfit'),
        grossLoss: t('financialReports.profitLoss.grossLoss'),
        netProfit: t('financialReports.profitLoss.netProfit'),
        netLoss: t('financialReports.profitLoss.netLoss'),
        total: t('financialReports.total'),
        date: t('ledgerVouchers.colDate'),
        voucherType: t('ledgerVouchers.colType'),
        voucherNo: t('ledgerVouchers.colVoucherNo'),
        runningBalance: t('ledgerVouchers.colRunning'),
      },
    }),
    [activeCompany, fromDateIso, t, toDateIso]
  );

  return {
    activeCompany,
    companyLoading,
    openWizard,
    loading,
    activeFy: viewedFy,
    financialYears: fys,
    groups,
    ledgers: scopedData.ledgers,
    voucherTypes,
    vouchers: scopedData.vouchers,
    entries,
    billRefs,
    units,
    stockGroups,
    godowns,
    stockItems: scopedData.stockItems,
    stockLines,
    valuationMethod,
    hsnSac,
    gstRates,
    voucherGstLines,
    tdsNatures,
    tdsEntries,
    gstRoundingPolicy,
    gstDefaultRateBps,
    defaultInvoiceBankLedgerId,
    ageingBoundaries,
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
    reload: loadData,
  };
}
