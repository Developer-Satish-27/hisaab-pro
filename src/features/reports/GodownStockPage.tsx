import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { buildGodownStockReport } from '../../accounting/stock/reports';
import { fromQtyMilli } from '../../accounting/stock/units';
import { formatINR } from '../../core/money';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

export function GodownStockPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const {
    activeCompany,
    companyLoading,
    openWizard,
    activeFy,
    units,
    godowns,
    stockGroups,
    stockItems,
    vouchers,
    voucherTypes,
    stockLines,
    valuationMethod,
    fromDateIso,
    toDateIso,
    setDateRange,
  } = useReportData();

  const { rows, computeMs } = useMemo(() => {
    const t0 = performance.now();
    const res = buildGodownStockReport({
      items: stockItems,
      units,
      godowns,
      stockGroups,
      vouchers,
      voucherTypes,
      stockLines,
      fromDateIso,
      toDateIso,
      defaultMethod: valuationMethod,
    });
    return { rows: res, computeMs: Math.round(performance.now() - t0) };
  }, [
    fromDateIso,
    godowns,
    stockGroups,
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
        <h1 className="page-title">{t('inventory.reports.godownTitle')}</h1>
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
          <h1 className="page-title">{t('inventory.reports.godownTitle')}</h1>
          <p className="page-subtitle">{t('inventory.reports.godownSubtitle')}</p>
        </div>
        <button type="button" className="icon-btn" onClick={() => void navigate('/reports')}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{t('common.back')}</span>
        </button>
      </div>

      {activeCompany && (
        <ReportToolbar
          companyName={activeCompany.name}
          reportTitle={t('inventory.reports.godownTitle')}
          fromDateIso={fromDateIso}
          toDateIso={toDateIso}
          activeFy={activeFy}
          onChangeRange={setDateRange}
          computeMs={computeMs}
        />
      )}

      <div className="form-stack">
        {rows.map((entry) => (
          <section
            key={entry.godown.id}
            className="page-card"
            style={{ padding: 16 }}
            data-testid={`godown-section-${entry.godown.name}`}
          >
            <div className="toolbar-row" style={{ marginBottom: 8 }}>
              <h2 className="section-title">
                {entry.godown.name}
                {entry.godown.location ? ` (${entry.godown.location})` : ''}
              </h2>
              <strong>
                {t('inventory.reports.colClosingValue')}:{' '}
                {formatINR(entry.totalEstimatedValuePaise)}
              </strong>
            </div>

            {entry.items.length === 0 ? (
              <p className="ledger-alias">{t('inventory.reports.emptyGodown')}</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t('inventory.fields.itemName')}</th>
                      <th className="num-col">{t('inventory.reports.colClosingQty')}</th>
                      <th className="num-col">{t('inventory.reports.colClosingValue')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entry.items.map((itemRow) => (
                      <tr
                        key={itemRow.item.id}
                        className="report-row-clickable"
                        onClick={() =>
                          void navigate(
                            `/reports/stock-item/${itemRow.item.id}?from=${fromDateIso}&to=${toDateIso}`
                          )
                        }
                      >
                        <td>{itemRow.item.name}</td>
                        <td
                          className="num-col"
                          data-testid={`godown-${entry.godown.name}-item-${itemRow.item.name}-qty`}
                        >
                          {fromQtyMilli(itemRow.qtyMilli, 2)} {itemRow.unitSymbol}
                        </td>
                        <td className="num-col">{formatINR(itemRow.estimatedValuePaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
