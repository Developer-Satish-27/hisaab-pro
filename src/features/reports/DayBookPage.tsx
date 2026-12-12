import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Ban, History, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import type { AuditLogRecord, LedgerRecord, VoucherTypeCode } from '../../accounting/types';
import { formatDisplayDate, isDateInRange } from '../../core/dates';
import { formatINR, fromPaise } from '../../core/money';
import {
  cancelVoucher,
  listAuditLogs,
  listFinancialYears,
  listLedgers,
  listVouchersWithEntries,
  softDeleteVoucher,
  type VoucherWithDetails,
} from '../../data/repositories';
import { VirtualizedList } from '../../ui/components/VirtualizedList';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useCompany } from '../company/useCompany';
import { AuditLogModal } from '../vouchers/AuditLogModal';

export function DayBookPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const formatError = useDomainErrorMessage();
  const { activeCompany, loading: companyLoading, openWizard } = useCompany();

  const [bundles, setBundles] = useState<VoucherWithDetails[]>([]);
  const [ledgers, setLedgers] = useState<LedgerRecord[]>([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | VoucherTypeCode>('ALL');
  const [search, setSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [auditTarget, setAuditTarget] = useState<{ number: string; logs: AuditLogRecord[] } | null>(
    null
  );

  const loadDayBook = useCallback(async () => {
    if (!activeCompany) return;
    const [fyList, lList, vList] = await Promise.all([
      listFinancialYears(activeCompany.dbName),
      listLedgers(activeCompany.dbName),
      listVouchersWithEntries(activeCompany.dbName),
    ]);
    const activeFy = fyList.find((f) => f.isActive) ?? fyList[0];
    setFromDate((prev) => prev || activeFy?.startIso || activeCompany.fyStartIso);
    setToDate((prev) => prev || activeFy?.endIso || '');
    setLedgers(lList);
    setBundles(vList);
  }, [activeCompany]);

  useEffect(() => {
    void loadDayBook();
  }, [loadDayBook]);

  const ledgerNameMap = useMemo(() => new Map(ledgers.map((l) => [l.id, l.name])), [ledgers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bundles.filter((b) => {
      if (typeFilter !== 'ALL' && b.voucherType.code !== typeFilter) return false;
      if (fromDate && toDate && !isDateInRange(b.voucher.dateIso, fromDate, toDate)) return false;

      if (!q) return true;
      const ledgerNames = b.entries.map((e) => ledgerNameMap.get(e.ledgerId) ?? '').join(' ');
      const totalDr = b.entries
        .filter((e) => e.side === 'Dr')
        .reduce((acc, e) => acc + e.amountPaise, 0);
      const amtPlain = fromPaise(totalDr);
      const amtFormatted = formatINR(totalDr);
      const haystack = [
        b.voucher.voucherNumber,
        b.voucher.referenceNo ?? '',
        b.voucher.narration,
        b.voucherType.name,
        ledgerNames,
        amtPlain,
        amtFormatted,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [bundles, fromDate, ledgerNameMap, search, toDate, typeFilter]);

  const handleCancel = async (bundle: VoucherWithDetails) => {
    if (!activeCompany) return;
    setErrorMsg(null);
    try {
      await cancelVoucher(activeCompany.dbName, bundle.voucher.id);
      await loadDayBook();
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleDelete = async (bundle: VoucherWithDetails) => {
    if (!activeCompany) return;
    setErrorMsg(null);
    try {
      await softDeleteVoucher(activeCompany.dbName, bundle.voucher.id);
      await loadDayBook();
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleOpenAudit = async (bundle: VoucherWithDetails) => {
    if (!activeCompany) return;
    const logs = await listAuditLogs(activeCompany.dbName, bundle.voucher.id);
    setAuditTarget({ number: bundle.voucher.voucherNumber, logs });
  };

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('dayBook.title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('dayBook.title')}</h1>
          <p className="page-subtitle">{t('dayBook.subtitle')}</p>
        </div>
        <button
          type="button"
          className="icon-btn is-primary"
          onClick={() => void navigate('/vouchers/payment')}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{t('nav.newVoucher')}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="error-banner" role="alert" style={{ marginBottom: 12 }}>
          {errorMsg}
        </div>
      )}

      <div className="filter-bar" style={{ marginBottom: 12 }}>
        <label className="form-field">
          <span>{t('dayBook.fromDate')}</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
            }}
          />
        </label>
        <label className="form-field">
          <span>{t('dayBook.toDate')}</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
            }}
          />
        </label>
        <label className="form-field">
          <span>{t('vouchers.typeLabel')}</span>
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'ALL' | VoucherTypeCode);
            }}
            data-testid="daybook-type-filter"
          >
            <option value="ALL">{t('dayBook.allTypes')}</option>
            <option value="CONTRA">{t('routes.vouchers.types.contra')}</option>
            <option value="PAYMENT">{t('routes.vouchers.types.payment')}</option>
            <option value="RECEIPT">{t('routes.vouchers.types.receipt')}</option>
            <option value="JOURNAL">{t('routes.vouchers.types.journal')}</option>
            <option value="SALES">{t('routes.vouchers.types.sales')}</option>
            <option value="PURCHASE">{t('routes.vouchers.types.purchase')}</option>
            <option value="CREDIT_NOTE">{t('routes.vouchers.types.creditNote')}</option>
            <option value="DEBIT_NOTE">{t('routes.vouchers.types.debitNote')}</option>
            <option value="STOCK_JOURNAL">{t('routes.vouchers.types.stockJournal')}</option>
          </select>
        </label>
        <label className="form-field" style={{ flex: '2 1 220px' }}>
          <span>{t('dayBook.countSummary', { count: filtered.length })}</span>
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
            placeholder={t('dayBook.searchPlaceholder')}
            data-testid="daybook-search-input"
          />
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="placeholder-banner">{t('dayBook.empty')}</div>
      ) : (
        <VirtualizedList
          items={filtered}
          itemHeight={96}
          maxHeight={460}
          getKey={(item) => item.voucher.id}
          ariaLabel={t('dayBook.title')}
          renderRow={(bundle) => {
            const isCancelled = bundle.voucher.status === 'cancelled';
            const totalDr = bundle.entries
              .filter((e) => e.side === 'Dr')
              .reduce((acc, e) => acc + e.amountPaise, 0);
            const particulars = bundle.entries
              .map((e) => `${ledgerNameMap.get(e.ledgerId) ?? e.ledgerId} (${e.side})`)
              .join(' • ');

            return (
              <div
                className="ledger-row"
                data-testid={`daybook-row-${bundle.voucher.voucherNumber}`}
              >
                <div className="ledger-row-main">
                  <div className="ledger-row-title">
                    <span className="kbd-badge">{formatDisplayDate(bundle.voucher.dateIso)}</span>
                    <span className="status-chip">{bundle.voucherType.name}</span>
                    <strong>{bundle.voucher.voucherNumber}</strong>
                    {isCancelled && (
                      <span className="status-chip is-gold">{t('vouchers.cancelledBadge')}</span>
                    )}
                  </div>
                  <div className="ledger-row-sub" title={particulars}>
                    {particulars}
                    {bundle.voucher.narration ? ` — ${bundle.voucher.narration}` : ''}
                  </div>
                </div>

                <div className="ledger-row-right">
                  <span
                    className="ledger-balance"
                    style={
                      isCancelled ? { textDecoration: 'line-through', opacity: 0.6 } : undefined
                    }
                  >
                    {formatINR(totalDr)}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void navigate(`/vouchers/edit/${bundle.voucher.id}`)}
                    aria-label={`${t('dayBook.editBtn')} ${bundle.voucher.voucherNumber}`}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  {['SALES', 'PURCHASE', 'CREDIT_NOTE', 'DEBIT_NOTE'].includes(
                    bundle.voucherType.code
                  ) && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void navigate(`/vouchers/print/${bundle.voucher.id}`)}
                      aria-label={`${t('invoicePrint.printInvoiceBtn')} ${bundle.voucher.voucherNumber}`}
                      data-testid={`daybook-print-${bundle.voucher.voucherNumber}`}
                    >
                      <Printer size={15} aria-hidden="true" />
                    </button>
                  )}
                  {!isCancelled && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void handleCancel(bundle)}
                      aria-label={`${t('dayBook.cancelBtn')} ${bundle.voucher.voucherNumber}`}
                      data-testid={`daybook-cancel-${bundle.voucher.voucherNumber}`}
                    >
                      <Ban size={15} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn is-danger"
                    onClick={() => void handleDelete(bundle)}
                    aria-label={`${t('dayBook.deleteBtn')} ${bundle.voucher.voucherNumber}`}
                    data-testid={`daybook-delete-${bundle.voucher.voucherNumber}`}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void handleOpenAudit(bundle)}
                    aria-label={`${t('dayBook.auditBtn')} ${bundle.voucher.voucherNumber}`}
                  >
                    <History size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          }}
        />
      )}

      <AuditLogModal
        open={Boolean(auditTarget)}
        title={t('dayBook.auditTitle', { number: auditTarget?.number ?? '' })}
        logs={auditTarget?.logs ?? []}
        onClose={() => {
          setAuditTarget(null);
        }}
      />
    </div>
  );
}
