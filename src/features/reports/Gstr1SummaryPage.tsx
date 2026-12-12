import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, FileDown } from 'lucide-react';
import { buildGstr1SummaryReport } from '../../accounting/gst/reports';
import { formatDisplayDate } from '../../core/dates';
import { formatINR, fromPaise } from '../../core/money';
import { buildGstr1Workbook, downloadCsv, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

type Gstr1Tab = 'b2b' | 'b2c' | 'cdnr' | 'hsn';

export function Gstr1SummaryPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Gstr1Tab>('b2b');
  const {
    activeCompany,
    companyLoading,
    openWizard,
    activeFy,
    ledgers,
    voucherTypes,
    vouchers,
    voucherGstLines,
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
  } = useReportData();

  const { report, computeMs } = useMemo(() => {
    const t0 = performance.now();
    const res = buildGstr1SummaryReport({
      vouchers,
      voucherTypes,
      gstLines: voucherGstLines,
      ledgers,
      fromDateIso,
      toDateIso,
    });
    return { report: res, computeMs: Math.round(performance.now() - t0) };
  }, [fromDateIso, ledgers, toDateIso, voucherGstLines, voucherTypes, vouchers]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('tax.reports.gstr1Title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const handleExportCsv = () => {
    if (tab === 'b2b' || tab === 'cdnr') {
      const list = tab === 'b2b' ? report.b2b : report.cdnr;
      downloadCsv(
        [
          'Party GSTIN',
          'Party Name',
          'Invoice No',
          'Date',
          'Place of Supply',
          'RCM',
          'Taxable Value',
          'CGST',
          'SGST',
          'IGST',
          'Cess',
          'Invoice Value',
        ],
        list.map((r) => [
          r.partyGstin,
          r.partyName,
          r.voucherNumber,
          r.dateIso,
          r.placeOfSupply,
          r.isReverseCharge ? 'Y' : 'N',
          fromPaise(r.taxablePaise),
          fromPaise(r.cgstPaise),
          fromPaise(r.sgstPaise),
          fromPaise(r.igstPaise),
          fromPaise(r.cessPaise),
          fromPaise(r.invoiceValuePaise),
        ]),
        `GSTR1_${tab}_${fromDateIso}_${toDateIso}.csv`
      );
      return;
    }
    if (tab === 'b2c') {
      downloadCsv(
        ['Bucket', 'Place of Supply', 'Rate %', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Cess'],
        report.b2c.map((r) => [
          r.bucket,
          r.placeOfSupply,
          (r.gstRateBps / 100).toFixed(2),
          fromPaise(r.taxablePaise),
          fromPaise(r.cgstPaise),
          fromPaise(r.sgstPaise),
          fromPaise(r.igstPaise),
          fromPaise(r.cessPaise),
        ]),
        `GSTR1_b2c_${fromDateIso}_${toDateIso}.csv`
      );
      return;
    }
    downloadCsv(
      ['HSN/SAC', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Cess', 'Total Tax'],
      report.hsnSummary.map((r) => [
        r.hsnCode,
        fromPaise(r.taxablePaise),
        fromPaise(r.cgstPaise),
        fromPaise(r.sgstPaise),
        fromPaise(r.igstPaise),
        fromPaise(r.cessPaise),
        fromPaise(r.totalTaxPaise),
      ]),
      `GSTR1_hsn_${fromDateIso}_${toDateIso}.csv`
    );
  };

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('tax.reports.gstr1Title')}</h1>
          <p className="page-subtitle">{t('tax.reports.gstr1Subtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <Link to="/reports/gst-summary" className="icon-btn">
            {t('tax.reports.gstSummaryTitle')}
          </Link>
          <button
            type="button"
            className="icon-btn"
            onClick={handleExportCsv}
            data-testid="gstr1-csv-btn"
          >
            <FileDown size={15} />
            <span>{t('tax.reports.exportCsv')}</span>
          </button>
        </div>
      </div>

      <ReportToolbar
        companyName={activeCompany?.name ?? ''}
        reportTitle={t('tax.reports.gstr1Title')}
        fromDateIso={fromDateIso}
        toDateIso={toDateIso}
        activeFy={activeFy}
        onChangeRange={setDateRange}
        computeMs={computeMs}
        onExportExcel={async () => {
          const wb = await buildGstr1Workbook(report, buildExcelMeta(t('tax.reports.gstr1Title')));
          await downloadWorkbook(wb, `GSTR-1_${fromDateIso}_${toDateIso}.xlsx`);
        }}
      />

      {report.warnings.length > 0 && (
        <div
          className="banner banner-warning"
          style={{ marginBottom: '0.75rem' }}
          data-testid="gstr1-warnings-banner"
        >
          <AlertTriangle size={16} />
          <div>
            <strong>
              {t('tax.reports.gstinWarningsTitle', { count: report.warnings.length })}
            </strong>
            <ul style={{ margin: '0.25rem 0 0 1.25rem' }}>
              {report.warnings.map((w) => (
                <li key={`${w.voucherId}-${w.code}`}>
                  <Link to={`/vouchers/edit/${w.voucherId}`}>{w.voucherNumber}</Link> —{' '}
                  {w.partyName} ({formatDisplayDate(w.dateIso)}):{' '}
                  {w.code === 'MISSING_GSTIN'
                    ? t('tax.reports.warningMissingGstin')
                    : t('tax.reports.warningInvalidGstin', { gstin: w.gstin ?? '' })}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="tab-strip no-print" role="tablist" style={{ marginBottom: '0.75rem' }}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'b2b'}
          className={`tab-btn ${tab === 'b2b' ? 'is-active' : ''}`}
          onClick={() => {
            setTab('b2b');
          }}
        >
          {t('tax.reports.b2bTab')} ({report.b2b.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'b2c'}
          className={`tab-btn ${tab === 'b2c' ? 'is-active' : ''}`}
          onClick={() => {
            setTab('b2c');
          }}
        >
          {t('tax.reports.b2cTab')} ({report.b2c.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cdnr'}
          className={`tab-btn ${tab === 'cdnr' ? 'is-active' : ''}`}
          onClick={() => {
            setTab('cdnr');
          }}
        >
          {t('tax.reports.cdnrTab')} ({report.cdnr.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'hsn'}
          className={`tab-btn ${tab === 'hsn' ? 'is-active' : ''}`}
          onClick={() => {
            setTab('hsn');
          }}
        >
          {t('tax.reports.hsnTab')} ({report.hsnSummary.length})
        </button>
      </div>

      {(tab === 'b2b' || tab === 'cdnr') && (
        <div className="table-wrap">
          <table className="data-table" data-testid={`gstr1-${tab}-table`}>
            <thead>
              <tr>
                <th>{t('tax.gstin')}</th>
                <th>{t('outstanding.colParty')}</th>
                <th>{t('vouchers.numberLabel')}</th>
                <th>{t('vouchers.dateLabel')}</th>
                <th>{t('tax.placeOfSupply')}</th>
                <th className="num-col">{t('tax.taxableValue')}</th>
                <th className="num-col">{t('tax.cgst')}</th>
                <th className="num-col">{t('tax.sgst')}</th>
                <th className="num-col">{t('tax.igst')}</th>
                <th className="num-col">{t('tax.cess')}</th>
              </tr>
            </thead>
            <tbody>
              {(tab === 'b2b' ? report.b2b : report.cdnr).map((r) => (
                <tr key={r.voucherId}>
                  <td>{r.partyGstin}</td>
                  <td>{r.partyName}</td>
                  <td>
                    <Link to={`/vouchers/print/${r.voucherId}`}>{r.voucherNumber}</Link>
                  </td>
                  <td>{formatDisplayDate(r.dateIso)}</td>
                  <td>{r.placeOfSupply}</td>
                  <td className="num-col">{formatINR(r.taxablePaise)}</td>
                  <td className="num-col">{formatINR(r.cgstPaise)}</td>
                  <td className="num-col">{formatINR(r.sgstPaise)}</td>
                  <td className="num-col">{formatINR(r.igstPaise)}</td>
                  <td className="num-col">{formatINR(r.cessPaise)}</td>
                </tr>
              ))}
              {(tab === 'b2b' ? report.b2b : report.cdnr).length === 0 && (
                <tr>
                  <td colSpan={10} className="empty-state-cell">
                    {t('tax.reports.noRecords')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'b2c' && (
        <div className="table-wrap">
          <table className="data-table" data-testid="gstr1-b2c-table">
            <thead>
              <tr>
                <th>{t('tax.reports.bucket')}</th>
                <th>{t('tax.placeOfSupply')}</th>
                <th className="num-col">{t('tax.gstRate')}</th>
                <th className="num-col">{t('tax.taxableValue')}</th>
                <th className="num-col">{t('tax.cgst')}</th>
                <th className="num-col">{t('tax.sgst')}</th>
                <th className="num-col">{t('tax.igst')}</th>
                <th className="num-col">{t('tax.cess')}</th>
              </tr>
            </thead>
            <tbody>
              {report.b2c.map((r, i) => (
                <tr key={`${r.bucket}-${r.placeOfSupply}-${String(r.gstRateBps)}-${String(i)}`}>
                  <td>{r.bucket}</td>
                  <td>{r.placeOfSupply}</td>
                  <td className="num-col">{(r.gstRateBps / 100).toFixed(2)}%</td>
                  <td className="num-col">{formatINR(r.taxablePaise)}</td>
                  <td className="num-col">{formatINR(r.cgstPaise)}</td>
                  <td className="num-col">{formatINR(r.sgstPaise)}</td>
                  <td className="num-col">{formatINR(r.igstPaise)}</td>
                  <td className="num-col">{formatINR(r.cessPaise)}</td>
                </tr>
              ))}
              {report.b2c.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty-state-cell">
                    {t('tax.reports.noRecords')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'hsn' && (
        <div className="table-wrap">
          <table className="data-table" data-testid="gstr1-hsn-table">
            <thead>
              <tr>
                <th>{t('tax.hsnCode')}</th>
                <th className="num-col">{t('tax.taxableValue')}</th>
                <th className="num-col">{t('tax.cgst')}</th>
                <th className="num-col">{t('tax.sgst')}</th>
                <th className="num-col">{t('tax.igst')}</th>
                <th className="num-col">{t('tax.cess')}</th>
                <th className="num-col">{t('tax.totalTax')}</th>
              </tr>
            </thead>
            <tbody>
              {report.hsnSummary.map((r) => (
                <tr key={r.hsnCode}>
                  <td>{r.hsnCode}</td>
                  <td className="num-col">{formatINR(r.taxablePaise)}</td>
                  <td className="num-col">{formatINR(r.cgstPaise)}</td>
                  <td className="num-col">{formatINR(r.sgstPaise)}</td>
                  <td className="num-col">{formatINR(r.igstPaise)}</td>
                  <td className="num-col">{formatINR(r.cessPaise)}</td>
                  <td className="num-col">{formatINR(r.totalTaxPaise)}</td>
                </tr>
              ))}
              {report.hsnSummary.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-state-cell">
                    {t('tax.reports.noRecords')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="muted-text" style={{ marginTop: '0.75rem' }}>
        {t('tax.caDisclaimer')}
      </p>
    </div>
  );
}
