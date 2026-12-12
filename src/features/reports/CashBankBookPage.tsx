import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buildCashOrBankBook } from '../../accounting/reports/cashBankBook';
import { formatDisplayDate } from '../../core/dates';
import { formatINR } from '../../core/money';
import { buildCashBankBookWorkbook, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

interface CashBankBookPageProps {
  kind: 'cash' | 'bank';
}

export function CashBankBookPage({ kind }: CashBankBookPageProps) {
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
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
  } = useReportData();

  const [selectedLedgerId, setSelectedLedgerId] = useState<string>('');

  const report = useMemo(() => {
    return buildCashOrBankBook(
      kind,
      { groups, ledgers, vouchers, entries, voucherTypes },
      { fromDateIso, toDateIso },
      selectedLedgerId || undefined
    );
  }, [
    entries,
    fromDateIso,
    groups,
    kind,
    ledgers,
    selectedLedgerId,
    toDateIso,
    voucherTypes,
    vouchers,
  ]);

  const ns = kind === 'cash' ? 'financialReports.cashBook' : 'financialReports.bankBook';

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t(`${ns}.title`)}</h1>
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
          <h1 className="page-title">{t(`${ns}.title`)}</h1>
          <p className="page-subtitle">{t(`${ns}.subtitle`)}</p>
        </div>
      </div>

      {activeCompany && (
        <ReportToolbar
          companyName={activeCompany.name}
          reportTitle={t(`${ns}.title`)}
          fromDateIso={fromDateIso}
          toDateIso={toDateIso}
          activeFy={activeFy}
          onChangeRange={setDateRange}
          onExportExcel={async () => {
            const wb = await buildCashBankBookWorkbook(report, buildExcelMeta(t(`${ns}.title`)));
            await downloadWorkbook(wb, `hisaabpro-${kind}-book.xlsx`);
          }}
        />
      )}

      {report.accounts.length === 0 ? (
        <div className="placeholder-banner">{t(`${ns}.noAccounts`)}</div>
      ) : (
        <>
          <div className="report-table-wrap" style={{ marginBottom: 16 }}>
            <table className="report-table" data-testid={`${kind}-book-accounts`}>
              <thead>
                <tr>
                  <th>{t('financialReports.colParticulars')}</th>
                  <th className="num-col">{t('financialReports.colOpening')}</th>
                  <th className="num-col">{t('financialReports.colDebit')}</th>
                  <th className="num-col">{t('financialReports.colCredit')}</th>
                  <th className="num-col">{t('financialReports.colClosing')}</th>
                </tr>
              </thead>
              <tbody>
                {report.accounts.map((acc) => (
                  <tr
                    key={acc.ledger.id}
                    className={`report-clickable-row${
                      report.selectedStatement?.ledger.id === acc.ledger.id ? ' is-active-row' : ''
                    }`}
                    onClick={() => {
                      setSelectedLedgerId(acc.ledger.id);
                    }}
                  >
                    <td>
                      <strong>{acc.ledger.name}</strong>
                    </td>
                    <td className="num-col">
                      {formatINR(acc.opening.amountPaise, { side: acc.opening.side })}
                    </td>
                    <td className="num-col">{formatINR(acc.periodDrPaise)}</td>
                    <td className="num-col">{formatINR(acc.periodCrPaise)}</td>
                    <td className="num-col">
                      <strong>
                        {formatINR(acc.closing.amountPaise, { side: acc.closing.side })}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="tb-total-row">
                  <td>
                    <strong>{t('financialReports.total')}</strong>
                  </td>
                  <td className="num-col">
                    <strong>
                      {formatINR(report.totalOpening.amountPaise, {
                        side: report.totalOpening.side,
                      })}
                    </strong>
                  </td>
                  <td className="num-col">
                    <strong>{formatINR(report.totalPeriodDrPaise)}</strong>
                  </td>
                  <td className="num-col">
                    <strong>{formatINR(report.totalPeriodCrPaise)}</strong>
                  </td>
                  <td className="num-col">
                    <strong>
                      {formatINR(report.totalClosing.amountPaise, {
                        side: report.totalClosing.side,
                      })}
                    </strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {report.selectedStatement && (
            <>
              <h2 className="section-title" style={{ marginBottom: 8 }}>
                {report.selectedStatement.ledger.name}
              </h2>
              {report.selectedStatement.rows.length === 0 ? (
                <div className="placeholder-banner">{t('ledgerVouchers.empty')}</div>
              ) : (
                <div className="report-table-wrap">
                  <table className="report-table" data-testid={`${kind}-book-register`}>
                    <thead>
                      <tr>
                        <th>{t('ledgerVouchers.colDate')}</th>
                        <th>{t('ledgerVouchers.colParticulars')}</th>
                        <th>{t('ledgerVouchers.colType')}</th>
                        <th>{t('ledgerVouchers.colVoucherNo')}</th>
                        <th className="num-col">{t('ledgerVouchers.colDr')}</th>
                        <th className="num-col">{t('ledgerVouchers.colCr')}</th>
                        <th className="num-col">{t('ledgerVouchers.colRunning')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.selectedStatement.rows.map((row) => (
                        <tr
                          key={row.voucher.id}
                          className="report-clickable-row"
                          onClick={() => void navigate(`/vouchers/edit/${row.voucher.id}`)}
                        >
                          <td>{formatDisplayDate(row.voucher.dateIso)}</td>
                          <td>
                            {row.particulars}
                            {row.voucher.referenceNo ? ` (${row.voucher.referenceNo})` : ''}
                          </td>
                          <td>{row.voucherTypeName}</td>
                          <td>{row.voucher.voucherNumber}</td>
                          <td className="num-col">
                            {row.drPaise > 0 ? formatINR(row.drPaise) : '—'}
                          </td>
                          <td className="num-col">
                            {row.crPaise > 0 ? formatINR(row.crPaise) : '—'}
                          </td>
                          <td className="num-col">
                            <strong>
                              {formatINR(row.runningBalance.amountPaise, {
                                side: row.runningBalance.side,
                              })}
                            </strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
