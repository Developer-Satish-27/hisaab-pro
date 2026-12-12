import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { buildStockSummaryReport } from '../../accounting/stock/reports';
import { fromQtyMilli } from '../../accounting/stock/units';
import { formatINR } from '../../core/money';
import { buildStockSummaryWorkbook, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

export function StockSummaryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const {
    activeCompany,
    companyLoading,
    openWizard,
    activeFy,
    units,
    stockItems,
    vouchers,
    voucherTypes,
    stockLines,
    valuationMethod,
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
  } = useReportData();

  const unitsById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const { report, computeMs } = useMemo(() => {
    const t0 = performance.now();
    const res = buildStockSummaryReport({
      items: stockItems,
      vouchers,
      voucherTypes,
      stockLines,
      fromDateIso,
      toDateIso,
      defaultMethod: valuationMethod,
    });
    return { report: res, computeMs: Math.round(performance.now() - t0) };
  }, [fromDateIso, stockItems, stockLines, toDateIso, valuationMethod, voucherTypes, vouchers]);

  const visibleItems = useMemo(
    () => (lowStockOnly ? report.lowStockItems : report.items),
    [lowStockOnly, report.items, report.lowStockItems]
  );

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('inventory.reports.stockSummaryTitle')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('inventory.reports.stockSummaryTitle')}</h1>
          <p className="page-subtitle">{t('inventory.reports.stockSummarySubtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => {
                setLowStockOnly(e.target.checked);
              }}
              data-testid="stock-summary-low-stock-toggle"
            />
            <span>{t('inventory.reports.lowStockOnly')}</span>
          </label>
        </div>
      </div>

      {activeCompany && (
        <ReportToolbar
          companyName={activeCompany.name}
          reportTitle={t('inventory.reports.stockSummaryTitle')}
          fromDateIso={fromDateIso}
          toDateIso={toDateIso}
          activeFy={activeFy}
          onChangeRange={setDateRange}
          computeMs={computeMs}
          onExportExcel={async () => {
            const wb = await buildStockSummaryWorkbook(
              report,
              units,
              buildExcelMeta(t('inventory.reports.stockSummaryTitle'))
            );
            await downloadWorkbook(wb, 'hisaabpro-stock-summary.xlsx');
          }}
        />
      )}

      {report.negativeStockItems.length > 0 && (
        <div
          className="warning-banner"
          style={{ marginBottom: 12 }}
          data-testid="stock-summary-negative-banner"
        >
          <AlertTriangle size={16} aria-hidden="true" style={{ marginRight: 6 }} />
          <strong>
            {t('inventory.reports.negativeWarningBanner', {
              count: report.negativeStockItems.length,
              items: report.negativeStockItems.map((s) => s.item.name).join(', '),
            })}
          </strong>
        </div>
      )}

      {visibleItems.length === 0 ? (
        <div className="empty-state-box">
          <p>{t('inventory.emptyItems')}</p>
        </div>
      ) : (
        <div className="report-table-wrap">
          <table className="report-table" data-testid="stock-summary-table">
            <thead>
              <tr>
                <th>{t('inventory.fields.itemName')}</th>
                <th>{t('inventory.fields.valuationMethod')}</th>
                <th className="num-col">{t('inventory.reports.colOpening')}</th>
                <th className="num-col">{t('inventory.reports.colInward')}</th>
                <th className="num-col">{t('inventory.reports.colOutward')}</th>
                <th className="num-col">{t('inventory.reports.colClosingQty')}</th>
                <th className="num-col">{t('inventory.fields.rate')}</th>
                <th className="num-col">{t('inventory.reports.colClosingValue')}</th>
                <th>{t('common.status')}</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((s) => {
                const unit = unitsById.get(s.item.unitId);
                const dec = unit?.decimalPlaces ?? 2;
                const sym = unit?.symbol ?? '';
                return (
                  <tr
                    key={s.item.id}
                    className="report-row-clickable"
                    onClick={() =>
                      void navigate(
                        `/reports/stock-item/${s.item.id}?from=${fromDateIso}&to=${toDateIso}`
                      )
                    }
                    data-testid={`stock-summary-row-${s.item.name}`}
                  >
                    <td>
                      <div className="report-name-cell">
                        <ChevronRight size={14} aria-hidden="true" />
                        <span>{s.item.name}</span>
                      </div>
                    </td>
                    <td>{t(`inventory.methods.${s.methodUsed}`)}</td>
                    <td className="num-col">
                      {fromQtyMilli(s.openingQtyMilli, dec)} {sym}
                    </td>
                    <td className="num-col">
                      {fromQtyMilli(s.inwardQtyMilli, dec)} {sym}
                    </td>
                    <td className="num-col">
                      {fromQtyMilli(s.outwardQtyMilli, dec)} {sym}
                    </td>
                    <td className="num-col" data-testid={`stock-summary-qty-${s.item.name}`}>
                      <strong>
                        {fromQtyMilli(s.closingQtyMilli, dec)} {sym}
                      </strong>
                    </td>
                    <td className="num-col">{formatINR(s.closingRatePaise)}</td>
                    <td className="num-col" data-testid={`stock-summary-val-${s.item.name}`}>
                      <strong>{formatINR(s.closingValuePaise)}</strong>
                    </td>
                    <td>
                      {s.closingQtyMilli < 0 ? (
                        <span className="status-chip is-danger">
                          {t('inventory.statusNegative')}
                        </span>
                      ) : s.isLowStock ? (
                        <span className="status-chip is-gold">{t('inventory.statusLowStock')}</span>
                      ) : (
                        <span className="status-chip">{t('inventory.statusOk')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="report-total-row">
                <td colSpan={2}>
                  <strong>{t('financialReports.total')}</strong>
                </td>
                <td className="num-col">
                  <strong>{formatINR(report.totalOpeningValuePaise)}</strong>
                </td>
                <td className="num-col">
                  <strong>{formatINR(report.totalInwardValuePaise)}</strong>
                </td>
                <td className="num-col">
                  <strong>{formatINR(report.totalOutwardCostPaise)}</strong>
                </td>
                <td />
                <td />
                <td className="num-col" data-testid="stock-summary-closing-total">
                  <strong>{formatINR(report.totalClosingValuePaise)}</strong>
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
