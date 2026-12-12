import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buildBalanceSheet, type BalanceSheetLine } from '../../accounting/reports/balanceSheet';
import { computeInventoryStockOverrides } from '../../accounting/stock';
import { formatDisplayDate } from '../../core/dates';
import { formatINR } from '../../core/money';
import { buildBalanceSheetWorkbook, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

export function BalanceSheetPage() {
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
      fromDateIso: activeCompany?.booksBeginIso || fromDateIso,
      toDateIso,
      defaultMethod: valuationMethod,
    });
    const res = buildBalanceSheet(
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
        <h1 className="page-title">{t('financialReports.balanceSheet.title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const handleRowClick = (line: BalanceSheetLine) => {
    if (line.kind === 'group' && line.groupId) {
      void navigate(`/reports/group-summary/${line.groupId}?from=${fromDateIso}&to=${toDateIso}`);
    } else if (line.kind === 'profit_and_loss') {
      void navigate(`/reports/profit-loss?from=${fromDateIso}&to=${toDateIso}`);
    }
  };

  const renderLineLabel = (line: BalanceSheetLine) => {
    if (line.kind === 'profit_and_loss') {
      return line.amountPaise >= 0
        ? t('financialReports.balanceSheet.netProfit')
        : t('financialReports.balanceSheet.netLoss');
    }
    if (line.kind === 'opening_diff') {
      return t('financialReports.balanceSheet.openingDiff');
    }
    return line.label;
  };

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('financialReports.balanceSheet.title')}</h1>
          <p className="page-subtitle">
            {t('financialReports.balanceSheet.subtitle', {
              date: toDateIso ? formatDisplayDate(toDateIso) : '',
            })}
          </p>
        </div>
      </div>

      {activeCompany && (
        <ReportToolbar
          companyName={activeCompany.name}
          reportTitle={t('financialReports.balanceSheet.title')}
          fromDateIso={fromDateIso}
          toDateIso={toDateIso}
          activeFy={activeFy}
          onChangeRange={setDateRange}
          computeMs={computeMs}
          onExportExcel={async () => {
            const wb = await buildBalanceSheetWorkbook(
              report,
              buildExcelMeta(t('financialReports.balanceSheet.title'))
            );
            await downloadWorkbook(wb, 'hisaabpro-balance-sheet.xlsx');
          }}
        />
      )}

      {report.isBalanced ? (
        <div
          className="opening-summary-banner is-balanced"
          style={{ marginBottom: 12 }}
          data-testid="bs-balance-ok"
        >
          {t('financialReports.balanceSheet.balanced')}
        </div>
      ) : (
        <div className="error-banner" role="alert" style={{ marginBottom: 12 }}>
          {t('financialReports.balanceSheet.unbalancedError', {
            liabilities: formatINR(report.totalLiabilitiesPaise),
            assets: formatINR(report.totalAssetsPaise),
          })}
        </div>
      )}

      <div className="bs-two-col" data-testid="balance-sheet-grid">
        <div className="report-table-wrap">
          <table className="report-table" data-testid="bs-liabilities-table">
            <thead>
              <tr>
                <th>{t('financialReports.balanceSheet.liabilities')}</th>
                <th className="num-col">{t('financialReports.colAmount')}</th>
              </tr>
            </thead>
            <tbody>
              {report.liabilities.map((line) => (
                <tr
                  key={line.id}
                  className={line.kind !== 'opening_diff' ? 'report-clickable-row' : undefined}
                  onClick={() => {
                    handleRowClick(line);
                  }}
                  data-testid={`bs-row-${line.id}`}
                >
                  <td>{renderLineLabel(line)}</td>
                  <td className="num-col">{formatINR(line.amountPaise)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="tb-total-row">
                <td>
                  <strong>{t('financialReports.total')}</strong>
                </td>
                <td className="num-col">
                  <strong data-testid="bs-liabilities-total">
                    {formatINR(report.totalLiabilitiesPaise)}
                  </strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="report-table-wrap">
          <table className="report-table" data-testid="bs-assets-table">
            <thead>
              <tr>
                <th>{t('financialReports.balanceSheet.assets')}</th>
                <th className="num-col">{t('financialReports.colAmount')}</th>
              </tr>
            </thead>
            <tbody>
              {report.assets.map((line) => (
                <tr
                  key={line.id}
                  className={line.kind !== 'opening_diff' ? 'report-clickable-row' : undefined}
                  onClick={() => {
                    handleRowClick(line);
                  }}
                  data-testid={`bs-row-${line.id}`}
                >
                  <td>{renderLineLabel(line)}</td>
                  <td className="num-col">{formatINR(line.amountPaise)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="tb-total-row">
                <td>
                  <strong>{t('financialReports.total')}</strong>
                </td>
                <td className="num-col">
                  <strong data-testid="bs-assets-total">
                    {formatINR(report.totalAssetsPaise)}
                  </strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
