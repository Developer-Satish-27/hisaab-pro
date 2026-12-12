import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileDown } from 'lucide-react';
import { computeAllLedgerBalances } from '../../accounting/balances';
import { buildTdsReportsSummary } from '../../accounting/tds/tdsEngine';
import { formatINR, fromPaise } from '../../core/money';
import { buildTdsWorkbook, downloadCsv, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

export function TdsReportsPage() {
  const { t } = useTranslation();
  const {
    activeCompany,
    companyLoading,
    openWizard,
    activeFy,
    groups,
    ledgers,
    vouchers,
    entries,
    tdsNatures,
    tdsEntries,
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
  } = useReportData();

  const { report, computeMs } = useMemo(() => {
    const t0 = performance.now();
    const balancesByLedgerId = computeAllLedgerBalances(ledgers, entries, vouchers, groups, {
      fromDateIso,
      toDateIso,
    });
    const res = buildTdsReportsSummary({
      tdsEntries,
      tdsNatures,
      ledgers,
      vouchers,
      balancesByLedgerId,
      fromDateIso,
      toDateIso,
    });
    return { report: res, computeMs: Math.round(performance.now() - t0) };
  }, [entries, fromDateIso, groups, ledgers, tdsEntries, tdsNatures, toDateIso, vouchers]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('tax.reports.tdsTitle')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const handleExportCsv = () => {
    downloadCsv(
      ['Section', 'Nature', 'Deductions', 'Gross Amount', 'TDS Deducted'],
      report.sectionSummary.map((s) => [
        s.section,
        s.natureName,
        s.deductionCount,
        fromPaise(s.grossAmountPaise),
        fromPaise(s.tdsAmountPaise),
      ]),
      `TDS-Summary_${fromDateIso}_${toDateIso}.csv`
    );
  };

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('tax.reports.tdsTitle')}</h1>
          <p className="page-subtitle">{t('tax.reports.tdsSubtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <Link to="/masters" className="icon-btn">
            {t('routes.masters.tabs.tax')}
          </Link>
          <button
            type="button"
            className="icon-btn"
            onClick={handleExportCsv}
            data-testid="tds-csv-btn"
          >
            <FileDown size={15} />
            <span>{t('tax.reports.exportCsv')}</span>
          </button>
        </div>
      </div>

      <ReportToolbar
        companyName={activeCompany?.name ?? ''}
        reportTitle={t('tax.reports.tdsTitle')}
        fromDateIso={fromDateIso}
        toDateIso={toDateIso}
        activeFy={activeFy}
        onChangeRange={setDateRange}
        computeMs={computeMs}
        onExportExcel={async () => {
          const wb = await buildTdsWorkbook(report, buildExcelMeta(t('tax.reports.tdsTitle')));
          await downloadWorkbook(wb, `TDS-Reports_${fromDateIso}_${toDateIso}.xlsx`);
        }}
      />

      <div className="card-grid" style={{ marginBottom: '0.75rem' }}>
        <div className="info-card">
          <span className="muted-text">{t('tax.reports.totalTdsGross')}</span>
          <strong>{formatINR(report.totalGrossPaise)}</strong>
        </div>
        <div className="info-card">
          <span className="muted-text">{t('tax.reports.totalTdsDeducted')}</span>
          <strong data-testid="tds-total-deducted">
            {formatINR(report.totalTdsDeductedPaise)}
          </strong>
        </div>
        <div className="info-card">
          <span className="muted-text">{t('tax.reports.tdsOutstandingLedger')}</span>
          <strong data-testid="tds-outstanding-balance">
            {formatINR(Math.abs(report.tdsPayableLedgerBalancePaise), {
              side: report.tdsPayableLedgerBalancePaise >= 0 ? 'Cr' : 'Dr',
            })}
          </strong>
        </div>
      </div>

      <h2 className="section-title">{t('tax.reports.tdsSectionSummary')}</h2>
      <div className="table-wrap" style={{ marginBottom: '1rem' }}>
        <table className="data-table" data-testid="tds-section-table">
          <thead>
            <tr>
              <th>{t('tax.section')}</th>
              <th>{t('tax.natureName')}</th>
              <th className="num-col">{t('tax.reports.deductionCount')}</th>
              <th className="num-col">{t('tax.reports.grossAmount')}</th>
              <th className="num-col">{t('tax.tdsAmount')}</th>
            </tr>
          </thead>
          <tbody>
            {report.sectionSummary.map((s) => (
              <tr key={s.section}>
                <td>{s.section}</td>
                <td>{s.natureName}</td>
                <td className="num-col">{s.deductionCount}</td>
                <td className="num-col">{formatINR(s.grossAmountPaise)}</td>
                <td className="num-col">{formatINR(s.tdsAmountPaise)}</td>
              </tr>
            ))}
            {report.sectionSummary.length === 0 && (
              <tr>
                <td colSpan={5} className="empty-state-cell">
                  {t('tax.reports.noRecords')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h2 className="section-title">{t('tax.reports.tdsPartySummary')}</h2>
      <div className="table-wrap">
        <table className="data-table" data-testid="tds-party-table">
          <thead>
            <tr>
              <th>{t('outstanding.colParty')}</th>
              <th>{t('ledgers.form.panLabel')}</th>
              <th>{t('tax.section')}</th>
              <th className="num-col">{t('tax.reports.grossAmount')}</th>
              <th className="num-col">{t('tax.tdsAmount')}</th>
            </tr>
          </thead>
          <tbody>
            {report.partySummary.map((p) => (
              <tr key={`${p.partyLedgerId}-${p.section}`}>
                <td>{p.partyName}</td>
                <td>{p.pan || (p.withoutPan ? t('tax.withoutPanShort') : '—')}</td>
                <td>{p.section}</td>
                <td className="num-col">{formatINR(p.grossAmountPaise)}</td>
                <td className="num-col">{formatINR(p.tdsAmountPaise)}</td>
              </tr>
            ))}
            {report.partySummary.length === 0 && (
              <tr>
                <td colSpan={5} className="empty-state-cell">
                  {t('tax.reports.noRecords')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="muted-text" style={{ marginTop: '0.75rem' }}>
        {t('tax.caDisclaimer')}
      </p>
    </div>
  );
}
