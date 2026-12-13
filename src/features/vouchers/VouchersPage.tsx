import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type {
  BillRefRecord,
  FinancialYearRecord,
  GodownRecord,
  GroupRecord,
  GstRateRuleRecord,
  GstRoundingPolicy,
  LedgerRecord,
  StockItemRecord,
  StockLineRecord,
  TdsEntryRecord,
  TdsNatureRecord,
  UnitRecord,
  VoucherEntryRecord,
  VoucherGstLineRecord,
  VoucherRecord,
  VoucherTypeCode,
  VoucherTypeRecord,
} from '../../accounting/types';
import type { IsoDate } from '../../core/dates';
import {
  getCompanyTaxSettings,
  getLockDate,
  getVoucherWithEntries,
  listBillRefs,
  listFinancialYears,
  listGodowns,
  listGroups,
  listGstRateRules,
  listLedgers,
  listStockItems,
  listStockLines,
  listTdsEntries,
  listTdsNatures,
  listUnits,
  listVouchersWithEntries,
  listVoucherTypes,
} from '../../data/repositories';
import { VOUCHER_ROUTES } from '../../ui/navigation/routes';
import { useCompany } from '../company/useCompany';
import { VoucherEntryForm } from './VoucherEntryForm';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const SLUG_TO_CODE: Record<string, VoucherTypeCode> = {
  contra: 'CONTRA',
  payment: 'PAYMENT',
  receipt: 'RECEIPT',
  journal: 'JOURNAL',
  sales: 'SALES',
  purchase: 'PURCHASE',
  'credit-note': 'CREDIT_NOTE',
  'debit-note': 'DEBIT_NOTE',
  'stock-journal': 'STOCK_JOURNAL',
};

export function VouchersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { voucherType, voucherId } = useParams<{ voucherType?: string; voucherId?: string }>();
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
  const [godowns, setGodowns] = useState<GodownRecord[]>([]);
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [allStockLines, setAllStockLines] = useState<StockLineRecord[]>([]);
  const [gstRates, setGstRates] = useState<GstRateRuleRecord[]>([]);
  const [tdsNatures, setTdsNatures] = useState<TdsNatureRecord[]>([]);
  const [allTdsEntries, setAllTdsEntries] = useState<TdsEntryRecord[]>([]);
  const [gstRoundingPolicy, setGstRoundingPolicy] = useState<GstRoundingPolicy>('invoice');
  const [gstDefaultRateBps, setGstDefaultRateBps] = useState(1800);
  const [lockDateIso, setLockDateIso] = useState<IsoDate | null>(null);
  const [editingVoucher, setEditingVoucher] = useState<VoucherRecord | null>(null);
  const [editingEntries, setEditingEntries] = useState<VoucherEntryRecord[]>([]);
  const [editingBillRefs, setEditingBillRefs] = useState<BillRefRecord[]>([]);
  const [editingStockLines, setEditingStockLines] = useState<StockLineRecord[]>([]);
  const [editingGstLines, setEditingGstLines] = useState<VoucherGstLineRecord[]>([]);
  const [editingTdsEntry, setEditingTdsEntry] = useState<TdsEntryRecord | undefined>(undefined);

  const loadData = useCallback(
    async (silent = false) => {
      if (!activeCompany) {
        setLoading(false);
        return;
      }
      if (!silent) {
        setLoading(true);
      }
      try {
        const [
          fyList,
          gList,
          lList,
          vtList,
          bundleList,
          brList,
          uList,
          gdList,
          siList,
          slList,
          rateList,
          tdsNatList,
          tdsEntList,
          taxCfg,
          lock,
          editBundle,
        ] = await Promise.all([
          listFinancialYears(activeCompany.dbName),
          listGroups(activeCompany.dbName),
          listLedgers(activeCompany.dbName),
          listVoucherTypes(activeCompany.dbName),
          listVouchersWithEntries(activeCompany.dbName),
          listBillRefs(activeCompany.dbName),
          listUnits(activeCompany.dbName),
          listGodowns(activeCompany.dbName),
          listStockItems(activeCompany.dbName),
          listStockLines(activeCompany.dbName),
          listGstRateRules(activeCompany.dbName),
          listTdsNatures(activeCompany.dbName),
          listTdsEntries(activeCompany.dbName),
          getCompanyTaxSettings(activeCompany.dbName),
          getLockDate(activeCompany.dbName),
          voucherId
            ? getVoucherWithEntries(activeCompany.dbName, voucherId)
            : Promise.resolve(undefined),
        ]);

        setFys(fyList);
        setGroups(gList);
        setLedgers(lList);
        setVoucherTypes(vtList);
        setVouchers(bundleList.map((b) => b.voucher));
        setEntries(bundleList.flatMap((b) => [...b.entries]));
        setBillRefs(brList);
        setUnits(uList);
        setGodowns(gdList);
        setStockItems(siList);
        setAllStockLines(slList);
        setGstRates(rateList);
        setTdsNatures(tdsNatList);
        setAllTdsEntries(tdsEntList);
        setGstRoundingPolicy(taxCfg.roundingPolicy);
        setGstDefaultRateBps(taxCfg.defaultRateBps);
        setLockDateIso(lock);
        setEditingVoucher(editBundle?.voucher ?? null);
        setEditingEntries(editBundle ? [...editBundle.entries] : []);
        setEditingBillRefs(editBundle?.billRefs ? [...editBundle.billRefs] : []);
        setEditingStockLines(editBundle?.stockLines ? [...editBundle.stockLines] : []);
        setEditingGstLines(editBundle?.gstLines ? [...editBundle.gstLines] : []);
        setEditingTdsEntry(editBundle?.tdsEntry);
      } finally {
        setLoading(false);
      }
    },
    [activeCompany, voucherId]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const requestedCode: VoucherTypeCode | null = voucherType
    ? (SLUG_TO_CODE[voucherType] ?? null)
    : null;

  if (!voucherType && !voucherId) {
    return (
      <div className="page-card">
        <div className="page-header">
          <div>
            <h1 className="page-title">{t('routes.vouchers.title')}</h1>
            <p className="page-subtitle">{t('routes.vouchers.subtitle')}</p>
          </div>
        </div>

        <div className="card-grid">
          {VOUCHER_ROUTES.map((v) => (
            <button
              key={v.slug}
              type="button"
              className="quick-tile"
              onClick={() => void navigate(v.path)}
            >
              <span className="truncate">{t(v.labelKey)}</span>
              <Badge variant="outline" className="kbd-badge shrink-0">
                {v.defaultKey}
              </Badge>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const routeMeta = VOUCHER_ROUTES.find((r) => r.slug === voucherType);
  const fallbackTitle = t(routeMeta?.labelKey ?? 'routes.vouchers.title');

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card space-y-4">
        <h1 className="page-title">{fallbackTitle}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <Button type="button" variant="default" className="min-h-[44px] px-4" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </Button>
      </div>
    );
  }

  if (!activeCompany || loading) {
    return (
      <div className="page-card">
        <h1 className="page-title">{fallbackTitle}</h1>
      </div>
    );
  }

  const resolvedCode = editingVoucher
    ? (voucherTypes.find((vt) => vt.id === editingVoucher.voucherTypeId)?.code ?? 'PAYMENT')
    : (requestedCode ?? 'PAYMENT');

  return (
    <VoucherEntryForm
      company={activeCompany}
      voucherTypeCode={resolvedCode}
      financialYears={fys}
      groups={groups}
      ledgers={ledgers}
      voucherTypes={voucherTypes}
      allVouchers={vouchers}
      allEntries={entries}
      allBillRefs={billRefs}
      units={units}
      godowns={godowns}
      stockItems={stockItems}
      allStockLines={allStockLines}
      gstRates={gstRates}
      tdsNatures={tdsNatures}
      allTdsEntries={allTdsEntries}
      gstRoundingPolicy={gstRoundingPolicy}
      gstDefaultRateBps={gstDefaultRateBps}
      lockDateIso={lockDateIso}
      editingVoucher={editingVoucher}
      editingEntries={editingEntries}
      editingBillRefs={editingBillRefs}
      editingStockLines={editingStockLines}
      editingGstLines={editingGstLines}
      editingTdsEntry={editingTdsEntry}
      initialPartyId={searchParams.get('partyId') ?? undefined}
      onRefreshData={() => loadData(true)}
    />
  );
}
