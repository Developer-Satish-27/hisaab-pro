import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { buildStockItemLedgerReport } from '../../accounting/stock/reports';
import { fromQtyMilli } from '../../accounting/stock/units';
import { formatDisplayDate } from '../../core/dates';
import { formatINR } from '../../core/money';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

export function StockItemLedgerPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { stockItemId } = useParams<{ stockItemId?: string }>();

  const {
    activeCompany,
    companyLoading,
    openWizard,
    activeFy,
    units,
    godowns,
    stockItems,
    vouchers,
    voucherTypes,
    stockLines,
    valuationMethod,
    fromDateIso,
    toDateIso,
    setDateRange,
  } = useReportData();

  const [selectedItemId, setSelectedItemId] = useState(stockItemId ?? '');
  const activeItemId = selectedItemId || stockItemId || stockItems[0]?.id || '';
  const godownsById = useMemo(() => new Map(godowns.map((g) => [g.id, g])), [godowns]);

  const { report, computeMs } = useMemo(() => {
    const t0 = performance.now();
    const res = buildStockItemLedgerReport({
      stockItemId: activeItemId,
      items: stockItems,
      units,
      vouchers,
      voucherTypes,
      stockLines,
      fromDateIso,
      toDateIso,
      defaultMethod: valuationMethod,
    });
    return { report: res, computeMs: Math.round(performance.now() - t0) };
  }, [
    activeItemId,
    fromDateIso,
    stockItems,
    stockLines,
    toDateIso,
    units,
    valuationMethod,
    voucherTypes,
    vouchers,
  ]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('inventory.reports.itemLedgerTitle')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const dec = report.unit?.decimalPlaces ?? 2;
  const sym = report.unit?.symbol ?? '';

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('inventory.reports.itemLedgerTitle')}</h1>
          <p className="page-subtitle">{t('inventory.reports.itemLedgerSubtitle')}</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void navigate('/reports/stock-summary')}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{t('common.back')}</span>
        </button>
      </div>

      <div className="toolbar-row no-print" style={{ marginBottom: 12 }}>
        <label className="form-field" style={{ minWidth: 260 }}>
          <span>{t('inventory.fields.itemName')}</span>
          <select
            value={activeItemId}
            onChange={(e) => {
              setSelectedItemId(e.target.value);
            }}
            data-testid="stock-ledger-item-select"
          >
            {stockItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {activeCompany && (
        <ReportToolbar
          companyName={activeCompany.name}
          reportTitle={`${t('inventory.reports.itemLedgerTitle')} — ${report.summary?.item.name ?? ''}`}
          fromDateIso={fromDateIso}
          toDateIso={toDateIso}
          activeFy={activeFy}
          onChangeRange={setDateRange}
          computeMs={computeMs}
        />
      )}

      {report.summary && (
        <div className="opening-summary-banner is-balanced" style={{ marginBottom: 14 }}>
          <div className="opening-summary-row">
            <span>
              {t('inventory.reports.colOpening')}:{' '}
              <strong>
                {fromQtyMilli(report.summary.openingQtyMilli, dec)} {sym}
              </strong>{' '}
              ({formatINR(report.summary.openingValuePaise)})
            </span>
            <span>
              {t('inventory.reports.colClosingQty')}:{' '}
              <strong data-testid="stock-ledger-closing-qty">
                {fromQtyMilli(report.summary.closingQtyMilli, dec)} {sym}
              </strong>
            </span>
            <span>
              {t('inventory.reports.colClosingValue')}:{' '}
              <strong data-testid="stock-ledger-closing-value">
                {formatINR(report.summary.closingValuePaise)}
              </strong>
            </span>
          </div>
        </div>
      )}

      {report.movements.length === 0 ? (
        <div className="empty-state-box">
          <p>{t('inventory.reports.noMovements')}</p>
        </div>
      ) : (
        <div className="report-table-wrap">
          <table className="report-table" data-testid="stock-item-ledger-table">
            <thead>
              <tr>
                <th>{t('ledgerVouchers.colDate')}</th>
                <th>{t('ledgerVouchers.colType')}</th>
                <th>{t('ledgerVouchers.colVoucherNo')}</th>
                <th>{t('inventory.fields.godown')}</th>
                <th className="num-col">{t('inventory.reports.colInward')}</th>
                <th className="num-col">{t('inventory.reports.colOutward')}</th>
                <th className="num-col">{t('inventory.reports.colCostValue')}</th>
                <th className="num-col">{t('inventory.reports.colRunningQty')}</th>
                <th className="num-col">{t('inventory.reports.colRunningValue')}</th>
              </tr>
            </thead>
            <tbody>
              {report.movements.map((m, idx) => (
                <tr
                  key={`${m.voucherId}_${String(idx)}`}
                  className="report-row-clickable"
                  onClick={() => void navigate(`/vouchers/edit/${m.voucherId}`)}
                >
                  <td>{formatDisplayDate(m.dateIso)}</td>
                  <td>{m.voucherTypeName}</td>
                  <td>{m.voucherNumber}</td>
                  <td>{godownsById.get(m.godownId)?.name ?? m.godownId}</td>
                  <td className="num-col">
                    {m.direction === 'in' ? `${fromQtyMilli(m.baseQtyMilli, dec)} ${sym}` : '—'}
                  </td>
                  <td className="num-col">
                    {m.direction === 'out' ? `${fromQtyMilli(m.baseQtyMilli, dec)} ${sym}` : '—'}
                  </td>
                  <td className="num-col">{formatINR(m.costValuePaise)}</td>
                  <td className="num-col">
                    {fromQtyMilli(m.runningQtyMilli, dec)} {sym}
                  </td>
                  <td className="num-col">{formatINR(m.runningValuePaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
