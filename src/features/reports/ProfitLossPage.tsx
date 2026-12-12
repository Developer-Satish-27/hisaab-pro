import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buildProfitAndLoss } from '../../accounting/reports/profitAndLoss';
import { computeInventoryStockOverrides } from '../../accounting/stock';
import { formatINR } from '../../core/money';
import { buildProfitLossWorkbook, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

export function ProfitLossPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    activeCompany,
    companyLoading,
    openWizard,
    activeFy,
    groups,
    ledgers,
    voucherTypes,
    vouchers,
    entries,
    stockItems,
    stockLines,
    valuationMethod,
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
  } = useReportData();

  const { report, computeMs } = useMemo(() => {
    const t0 = performance.now();
    const overrides = computeInventoryStockOverrides({
      enableInventory: activeCompany?.features.enableInventory ?? false,
      items: stockItems,
      vouchers,
      voucherTypes,
      stockLines,
      fromDateIso,
      toDateIso,
      defaultMethod: valuationMethod,
    });
    const res = buildProfitAndLoss(
      { groups, ledgers, vouchers, entries },
      {
        fromDateIso,
        toDateIso,
        booksBeginIso: activeCompany?.booksBeginIso,
        ...overrides,
      }
    );
    return { report: res, computeMs: Math.round(performance.now() - t0) };
  }, [
    activeCompany?.booksBeginIso,
    activeCompany?.features.enableInventory,
    entries,
    fromDateIso,
    groups,
    ledgers,
    stockItems,
    stockLines,
    toDateIso,
    valuationMethod,
    voucherTypes,
    vouchers,
  ]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('financialReports.profitLoss.title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const drillGroup = (groupId?: string) => {
    if (!groupId) return;
    void navigate(`/reports/group-summary/${groupId}?from=${fromDateIso}&to=${toDateIso}`);
  };

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('financialReports.profitLoss.title')}</h1>
          <p className="page-subtitle">{t('financialReports.profitLoss.subtitle')}</p>
        </div>
      </div>

      {activeCompany && (
        <ReportToolbar
          companyName={activeCompany.name}
          reportTitle={t('financialReports.profitLoss.title')}
          fromDateIso={fromDateIso}
          toDateIso={toDateIso}
          activeFy={activeFy}
          onChangeRange={setDateRange}
          computeMs={computeMs}
          onExportExcel={async () => {
            const wb = await buildProfitLossWorkbook(
              report,
              buildExcelMeta(t('financialReports.profitLoss.title'))
            );
            await downloadWorkbook(wb, 'hisaabpro-profit-and-loss.xlsx');
          }}
        />
      )}

      <h2 className="section-title" style={{ marginBottom: 8 }}>
        {t('financialReports.profitLoss.tradingHeading')}
      </h2>
      <div className="bs-two-col">
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>{t('financialReports.colParticulars')} (Dr)</th>
                <th className="num-col">{t('financialReports.colAmount')}</th>
              </tr>
            </thead>
            <tbody>
              {report.stockIncludedInTrading && (
                <tr>
                  <td>{t('financialReports.profitLoss.openingStock')}</td>
                  <td className="num-col">{formatINR(report.openingStockPaise)}</td>
                </tr>
              )}
              {report.tradingDebitLines.map((line) => (
                <tr
                  key={line.id}
                  className="report-clickable-row"
                  onClick={() => {
                    drillGroup(line.groupId);
                  }}
                >
                  <td>{line.label}</td>
                  <td className="num-col">{formatINR(line.amountPaise)}</td>
                </tr>
              ))}
              {report.grossProfitPaise >= 0 && (
                <tr className="tb-total-row">
                  <td>
                    <strong>{t('financialReports.profitLoss.grossProfit')}</strong>
                  </td>
                  <td className="num-col">
                    <strong data-testid="pnl-gross-profit">
                      {formatINR(report.grossProfitPaise)}
                    </strong>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>{t('financialReports.colParticulars')} (Cr)</th>
                <th className="num-col">{t('financialReports.colAmount')}</th>
              </tr>
            </thead>
            <tbody>
              {report.tradingCreditLines.map((line) => (
                <tr
                  key={line.id}
                  className="report-clickable-row"
                  onClick={() => {
                    drillGroup(line.groupId);
                  }}
                >
                  <td>{line.label}</td>
                  <td className="num-col">{formatINR(line.amountPaise)}</td>
                </tr>
              ))}
              {report.stockIncludedInTrading && (
                <tr>
                  <td>{t('financialReports.profitLoss.closingStock')}</td>
                  <td className="num-col">{formatINR(report.closingStockPaise)}</td>
                </tr>
              )}
              {report.grossProfitPaise < 0 && (
                <tr className="tb-total-row">
                  <td>
                    <strong>{t('financialReports.profitLoss.grossLoss')}</strong>
                  </td>
                  <td className="num-col">
                    <strong data-testid="pnl-gross-profit">
                      {formatINR(-report.grossProfitPaise)}
                    </strong>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <h2 className="section-title" style={{ margin: '18px 0 8px' }}>
        {t('financialReports.profitLoss.indirectHeading')}
      </h2>
      <div className="bs-two-col">
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>{t('financialReports.colParticulars')} (Dr)</th>
                <th className="num-col">{t('financialReports.colAmount')}</th>
              </tr>
            </thead>
            <tbody>
              {report.grossProfitPaise < 0 && (
                <tr>
                  <td>{t('financialReports.profitLoss.grossLoss')}</td>
                  <td className="num-col">{formatINR(-report.grossProfitPaise)}</td>
                </tr>
              )}
              {report.indirectDebitLines.map((line) => (
                <tr
                  key={line.id}
                  className="report-clickable-row"
                  onClick={() => {
                    drillGroup(line.groupId);
                  }}
                >
                  <td>{line.label}</td>
                  <td className="num-col">{formatINR(line.amountPaise)}</td>
                </tr>
              ))}
              {report.netProfitPaise >= 0 && (
                <tr className="tb-total-row">
                  <td>
                    <strong>{t('financialReports.profitLoss.netProfit')}</strong>
                  </td>
                  <td className="num-col">
                    <strong data-testid="pnl-net-profit">{formatINR(report.netProfitPaise)}</strong>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>{t('financialReports.colParticulars')} (Cr)</th>
                <th className="num-col">{t('financialReports.colAmount')}</th>
              </tr>
            </thead>
            <tbody>
              {report.grossProfitPaise >= 0 && (
                <tr>
                  <td>{t('financialReports.profitLoss.grossProfit')}</td>
                  <td className="num-col">{formatINR(report.grossProfitPaise)}</td>
                </tr>
              )}
              {report.indirectCreditLines.map((line) => (
                <tr
                  key={line.id}
                  className="report-clickable-row"
                  onClick={() => {
                    drillGroup(line.groupId);
                  }}
                >
                  <td>{line.label}</td>
                  <td className="num-col">{formatINR(line.amountPaise)}</td>
                </tr>
              ))}
              {report.netProfitPaise < 0 && (
                <tr className="tb-total-row">
                  <td>
                    <strong>{t('financialReports.profitLoss.netLoss')}</strong>
                  </td>
                  <td className="num-col">
                    <strong data-testid="pnl-net-profit">
                      {formatINR(-report.netProfitPaise)}
                    </strong>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
