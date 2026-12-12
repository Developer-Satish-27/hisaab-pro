import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, FileDown } from 'lucide-react';
import { computeAllLedgerBalances } from '../../accounting/balances';
import { buildGstSummaryReport } from '../../accounting/gst/reports';
import { formatINR, fromPaise } from '../../core/money';
import {
  buildGstSummaryWorkbook,
  downloadCsv,
  downloadWorkbook,
} from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

function formatNetAmount(paise: number): string {
  if (paise === 0) return formatINR(0);
  if (paise > 0) return formatINR(paise, { side: 'Cr' });
  return formatINR(-paise, { side: 'Dr' });
}

export function GstSummaryPage() {
  const { t } = useTranslation();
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
    voucherGstLines,
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
  } = useReportData();

  const { report, computeMs } = useMemo(() => {
    const t0 = performance.now();
    if (!activeCompany) {
      const zero = { cgstPaise: 0, sgstPaise: 0, igstPaise: 0, cessPaise: 0, totalPaise: 0 };
      return {
        report: {
          fromDateIso,
          toDateIso,
          outputTax: zero,
          rcmTaxLiability: zero,
          inputItc: zero,
          netPayable: zero,
          ledgerReconciliation: {
            cgstNetLedgerPaise: 0,
            sgstNetLedgerPaise: 0,
            igstNetLedgerPaise: 0,
            cessNetLedgerPaise: 0,
            totalNetLedgerPaise: 0,
          },
        },
        computeMs: 0,
      };
    }
    const balancesByLedgerId = computeAllLedgerBalances(ledgers, entries, vouchers, groups, {
      fromDateIso,
      toDateIso,
    });
    const res = buildGstSummaryReport({
      company: activeCompany,
      vouchers,
      voucherTypes,
      gstLines: voucherGstLines,
      ledgers,
      balancesByLedgerId,
      fromDateIso,
      toDateIso,
    });
    return { report: res, computeMs: Math.round(performance.now() - t0) };
  }, [
    activeCompany,
    entries,
    fromDateIso,
    groups,
    ledgers,
    toDateIso,
    voucherGstLines,
    voucherTypes,
    vouchers,
  ]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('tax.reports.gstSummaryTitle')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const reconciliationDiff =
    report.netPayable.totalPaise - report.ledgerReconciliation.totalNetLedgerPaise;

  const handleExportCsv = () => {
    downloadCsv(
      ['Particulars', 'CGST', 'SGST', 'IGST', 'Cess', 'Total'],
      [
        [
          t('tax.reports.outputTax'),
          fromPaise(report.outputTax.cgstPaise),
          fromPaise(report.outputTax.sgstPaise),
          fromPaise(report.outputTax.igstPaise),
          fromPaise(report.outputTax.cessPaise),
          fromPaise(report.outputTax.totalPaise),
        ],
        [
          t('tax.reports.rcmLiability'),
          fromPaise(report.rcmTaxLiability.cgstPaise),
          fromPaise(report.rcmTaxLiability.sgstPaise),
          fromPaise(report.rcmTaxLiability.igstPaise),
          fromPaise(report.rcmTaxLiability.cessPaise),
          fromPaise(report.rcmTaxLiability.totalPaise),
        ],
        [
          t('tax.reports.inputItc'),
          fromPaise(report.inputItc.cgstPaise),
          fromPaise(report.inputItc.sgstPaise),
          fromPaise(report.inputItc.igstPaise),
          fromPaise(report.inputItc.cessPaise),
          fromPaise(report.inputItc.totalPaise),
        ],
        [
          t('tax.reports.netPayable'),
          fromPaise(report.netPayable.cgstPaise),
          fromPaise(report.netPayable.sgstPaise),
          fromPaise(report.netPayable.igstPaise),
          fromPaise(report.netPayable.cessPaise),
          fromPaise(report.netPayable.totalPaise),
        ],
        [
          t('tax.reports.ledgerNetBalance'),
          fromPaise(report.ledgerReconciliation.cgstNetLedgerPaise),
          fromPaise(report.ledgerReconciliation.sgstNetLedgerPaise),
          fromPaise(report.ledgerReconciliation.igstNetLedgerPaise),
          fromPaise(report.ledgerReconciliation.cessNetLedgerPaise),
          fromPaise(report.ledgerReconciliation.totalNetLedgerPaise),
        ],
      ],
      `GST-Summary_${fromDateIso}_${toDateIso}.csv`
    );
  };

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('tax.reports.gstSummaryTitle')}</h1>
          <p className="page-subtitle">{t('tax.reports.gstSummarySubtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <Link to="/reports/gstr-1" className="icon-btn">
            {t('tax.reports.gstr1Title')}
          </Link>
          <Link to="/reports/gstr-3b" className="icon-btn">
            {t('tax.reports.gstr3bTitle')}
          </Link>
          <button
            type="button"
            className="icon-btn"
            onClick={handleExportCsv}
            data-testid="gst-summary-csv-btn"
          >
            <FileDown size={15} />
            <span>{t('tax.reports.exportCsv')}</span>
          </button>
        </div>
      </div>

      <ReportToolbar
        companyName={activeCompany?.name ?? ''}
        reportTitle={t('tax.reports.gstSummaryTitle')}
        fromDateIso={fromDateIso}
        toDateIso={toDateIso}
        activeFy={activeFy}
        onChangeRange={setDateRange}
        computeMs={computeMs}
        onExportExcel={async () => {
          const wb = await buildGstSummaryWorkbook(
            report,
            buildExcelMeta(t('tax.reports.gstSummaryTitle'))
          );
          await downloadWorkbook(wb, `GST-Summary_${fromDateIso}_${toDateIso}.xlsx`);
        }}
      />

      <div
        className={`banner ${reconciliationDiff === 0 ? 'banner-success' : 'banner-warning'}`}
        style={{ marginBottom: '0.75rem' }}
        data-testid="gst-reconciliation-banner"
      >
        {reconciliationDiff === 0 ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
        <span>
          {reconciliationDiff === 0
            ? t('tax.reports.reconciledMatch')
            : t('tax.reports.reconciledMismatch', {
                diff: formatINR(Math.abs(reconciliationDiff)),
              })}
        </span>
      </div>

      <div className="table-wrap">
        <table className="data-table" data-testid="gst-summary-table">
          <thead>
            <tr>
              <th>{t('financialReports.colParticulars')}</th>
              <th className="num-col">{t('tax.cgst')}</th>
              <th className="num-col">{t('tax.sgst')}</th>
              <th className="num-col">{t('tax.igst')}</th>
              <th className="num-col">{t('tax.cess')}</th>
              <th className="num-col">{t('financialReports.total')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t('tax.reports.outputTax')}</td>
              <td className="num-col">{formatINR(report.outputTax.cgstPaise)}</td>
              <td className="num-col">{formatINR(report.outputTax.sgstPaise)}</td>
              <td className="num-col">{formatINR(report.outputTax.igstPaise)}</td>
              <td className="num-col">{formatINR(report.outputTax.cessPaise)}</td>
              <td className="num-col">{formatINR(report.outputTax.totalPaise)}</td>
            </tr>
            <tr>
              <td>{t('tax.reports.rcmLiability')}</td>
              <td className="num-col">{formatINR(report.rcmTaxLiability.cgstPaise)}</td>
              <td className="num-col">{formatINR(report.rcmTaxLiability.sgstPaise)}</td>
              <td className="num-col">{formatINR(report.rcmTaxLiability.igstPaise)}</td>
              <td className="num-col">{formatINR(report.rcmTaxLiability.cessPaise)}</td>
              <td className="num-col">{formatINR(report.rcmTaxLiability.totalPaise)}</td>
            </tr>
            <tr>
              <td>{t('tax.reports.inputItc')}</td>
              <td className="num-col">{formatINR(report.inputItc.cgstPaise)}</td>
              <td className="num-col">{formatINR(report.inputItc.sgstPaise)}</td>
              <td className="num-col">{formatINR(report.inputItc.igstPaise)}</td>
              <td className="num-col">{formatINR(report.inputItc.cessPaise)}</td>
              <td className="num-col">{formatINR(report.inputItc.totalPaise)}</td>
            </tr>
            <tr className="table-total-row">
              <td>
                <strong>{t('tax.reports.netPayable')}</strong>
              </td>
              <td className="num-col">
                <strong>{formatNetAmount(report.netPayable.cgstPaise)}</strong>
              </td>
              <td className="num-col">
                <strong>{formatNetAmount(report.netPayable.sgstPaise)}</strong>
              </td>
              <td className="num-col">
                <strong>{formatNetAmount(report.netPayable.igstPaise)}</strong>
              </td>
              <td className="num-col">
                <strong>{formatNetAmount(report.netPayable.cessPaise)}</strong>
              </td>
              <td className="num-col" data-testid="gst-summary-net-payable">
                <strong>{formatNetAmount(report.netPayable.totalPaise)}</strong>
              </td>
            </tr>
            <tr>
              <td>{t('tax.reports.ledgerNetBalance')}</td>
              <td className="num-col">
                {formatNetAmount(report.ledgerReconciliation.cgstNetLedgerPaise)}
              </td>
              <td className="num-col">
                {formatNetAmount(report.ledgerReconciliation.sgstNetLedgerPaise)}
              </td>
              <td className="num-col">
                {formatNetAmount(report.ledgerReconciliation.igstNetLedgerPaise)}
              </td>
              <td className="num-col">
                {formatNetAmount(report.ledgerReconciliation.cessNetLedgerPaise)}
              </td>
              <td className="num-col" data-testid="gst-summary-ledger-balance">
                {formatNetAmount(report.ledgerReconciliation.totalNetLedgerPaise)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="muted-text" style={{ marginTop: '0.75rem' }}>
        {t('tax.caDisclaimer')}
      </p>
    </div>
  );
}
