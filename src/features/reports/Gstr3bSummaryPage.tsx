import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileDown } from 'lucide-react';
import { buildGstr3bSummaryReport } from '../../accounting/gst/reports';
import { formatINR, fromPaise } from '../../core/money';
import { buildGstr3bWorkbook, downloadCsv, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

export function Gstr3bSummaryPage() {
  const { t } = useTranslation();
  const {
    activeCompany,
    companyLoading,
    openWizard,
    activeFy,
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
    if (!activeCompany) {
      const zero = { taxablePaise: 0, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 };
      return {
        report: {
          fromDateIso,
          toDateIso,
          outwardTaxable31a: zero,
          outwardExemptNilComp31c: { taxablePaise: 0 },
          inwardRcm31d: zero,
          eligibleItc4a: { igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
          netTaxPayable: {
            cgstPaise: 0,
            sgstPaise: 0,
            igstPaise: 0,
            cessPaise: 0,
            totalPaise: 0,
          },
        },
        computeMs: 0,
      };
    }
    const res = buildGstr3bSummaryReport({
      company: activeCompany,
      vouchers,
      voucherTypes,
      gstLines: voucherGstLines,
      fromDateIso,
      toDateIso,
    });
    return { report: res, computeMs: Math.round(performance.now() - t0) };
  }, [activeCompany, fromDateIso, toDateIso, voucherGstLines, voucherTypes, vouchers]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('tax.reports.gstr3bTitle')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const handleExportCsv = () => {
    downloadCsv(
      ['Table / Nature', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess'],
      [
        [
          t('tax.reports.gstr3b31a'),
          fromPaise(report.outwardTaxable31a.taxablePaise),
          fromPaise(report.outwardTaxable31a.igstPaise),
          fromPaise(report.outwardTaxable31a.cgstPaise),
          fromPaise(report.outwardTaxable31a.sgstPaise),
          fromPaise(report.outwardTaxable31a.cessPaise),
        ],
        [
          t('tax.reports.gstr3b31c'),
          fromPaise(report.outwardExemptNilComp31c.taxablePaise),
          '0.00',
          '0.00',
          '0.00',
          '0.00',
        ],
        [
          t('tax.reports.gstr3b31d'),
          fromPaise(report.inwardRcm31d.taxablePaise),
          fromPaise(report.inwardRcm31d.igstPaise),
          fromPaise(report.inwardRcm31d.cgstPaise),
          fromPaise(report.inwardRcm31d.sgstPaise),
          fromPaise(report.inwardRcm31d.cessPaise),
        ],
        [
          t('tax.reports.gstr3b4a'),
          '0.00',
          fromPaise(report.eligibleItc4a.igstPaise),
          fromPaise(report.eligibleItc4a.cgstPaise),
          fromPaise(report.eligibleItc4a.sgstPaise),
          fromPaise(report.eligibleItc4a.cessPaise),
        ],
        [
          t('tax.reports.gstr3b61'),
          '',
          fromPaise(report.netTaxPayable.igstPaise),
          fromPaise(report.netTaxPayable.cgstPaise),
          fromPaise(report.netTaxPayable.sgstPaise),
          fromPaise(report.netTaxPayable.cessPaise),
        ],
      ],
      `GSTR-3B_${fromDateIso}_${toDateIso}.csv`
    );
  };

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('tax.reports.gstr3bTitle')}</h1>
          <p className="page-subtitle">{t('tax.reports.gstr3bSubtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <Link to="/reports/gst-summary" className="icon-btn">
            {t('tax.reports.gstSummaryTitle')}
          </Link>
          <button
            type="button"
            className="icon-btn"
            onClick={handleExportCsv}
            data-testid="gstr3b-csv-btn"
          >
            <FileDown size={15} />
            <span>{t('tax.reports.exportCsv')}</span>
          </button>
        </div>
      </div>

      <ReportToolbar
        companyName={activeCompany?.name ?? ''}
        reportTitle={t('tax.reports.gstr3bTitle')}
        fromDateIso={fromDateIso}
        toDateIso={toDateIso}
        activeFy={activeFy}
        onChangeRange={setDateRange}
        computeMs={computeMs}
        onExportExcel={async () => {
          const wb = await buildGstr3bWorkbook(
            report,
            buildExcelMeta(t('tax.reports.gstr3bTitle'))
          );
          await downloadWorkbook(wb, `GSTR-3B_${fromDateIso}_${toDateIso}.xlsx`);
        }}
      />

      <div className="table-wrap">
        <table className="data-table" data-testid="gstr3b-table">
          <thead>
            <tr>
              <th>{t('tax.reports.gstr3bSection')}</th>
              <th className="num-col">{t('tax.taxableValue')}</th>
              <th className="num-col">{t('tax.igst')}</th>
              <th className="num-col">{t('tax.cgst')}</th>
              <th className="num-col">{t('tax.sgst')}</th>
              <th className="num-col">{t('tax.cess')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t('tax.reports.gstr3b31a')}</td>
              <td className="num-col">{formatINR(report.outwardTaxable31a.taxablePaise)}</td>
              <td className="num-col">{formatINR(report.outwardTaxable31a.igstPaise)}</td>
              <td className="num-col">{formatINR(report.outwardTaxable31a.cgstPaise)}</td>
              <td className="num-col">{formatINR(report.outwardTaxable31a.sgstPaise)}</td>
              <td className="num-col">{formatINR(report.outwardTaxable31a.cessPaise)}</td>
            </tr>
            <tr>
              <td>{t('tax.reports.gstr3b31c')}</td>
              <td className="num-col">{formatINR(report.outwardExemptNilComp31c.taxablePaise)}</td>
              <td className="num-col">{formatINR(0)}</td>
              <td className="num-col">{formatINR(0)}</td>
              <td className="num-col">{formatINR(0)}</td>
              <td className="num-col">{formatINR(0)}</td>
            </tr>
            <tr>
              <td>{t('tax.reports.gstr3b31d')}</td>
              <td className="num-col">{formatINR(report.inwardRcm31d.taxablePaise)}</td>
              <td className="num-col">{formatINR(report.inwardRcm31d.igstPaise)}</td>
              <td className="num-col">{formatINR(report.inwardRcm31d.cgstPaise)}</td>
              <td className="num-col">{formatINR(report.inwardRcm31d.sgstPaise)}</td>
              <td className="num-col">{formatINR(report.inwardRcm31d.cessPaise)}</td>
            </tr>
            <tr>
              <td>{t('tax.reports.gstr3b4a')}</td>
              <td className="num-col">{formatINR(0)}</td>
              <td className="num-col">{formatINR(report.eligibleItc4a.igstPaise)}</td>
              <td className="num-col">{formatINR(report.eligibleItc4a.cgstPaise)}</td>
              <td className="num-col">{formatINR(report.eligibleItc4a.sgstPaise)}</td>
              <td className="num-col">{formatINR(report.eligibleItc4a.cessPaise)}</td>
            </tr>
            <tr className="table-total-row">
              <td>
                <strong>{t('tax.reports.gstr3b61')}</strong>
              </td>
              <td className="num-col">—</td>
              <td className="num-col">
                <strong>{formatINR(report.netTaxPayable.igstPaise)}</strong>
              </td>
              <td className="num-col">
                <strong>{formatINR(report.netTaxPayable.cgstPaise)}</strong>
              </td>
              <td className="num-col">
                <strong>{formatINR(report.netTaxPayable.sgstPaise)}</strong>
              </td>
              <td className="num-col">
                <strong>{formatINR(report.netTaxPayable.cessPaise)}</strong>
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
