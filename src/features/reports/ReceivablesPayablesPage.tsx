import { Fragment, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buildReceivablesPayablesReport } from '../../accounting/bills';
import { formatDisplayDate, todayIso } from '../../core/dates';
import { formatINR } from '../../core/money';
import { buildReceivablesPayablesWorkbook, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

interface ReceivablesPayablesPageProps {
  readonly kind: 'receivables' | 'payables';
}

type ViewTab = 'ageing' | 'bills' | 'overdue';

export function ReceivablesPayablesPage({ kind }: ReceivablesPayablesPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    activeCompany,
    companyLoading,
    openWizard,
    loading,
    activeFy,
    groups,
    ledgers,
    vouchers,
    entries,
    billRefs,
    ageingBoundaries,
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
  } = useReportData();

  const [tab, setTab] = useState<ViewTab>('ageing');
  const [expandedParties, setExpandedParties] = useState<Record<string, boolean>>({});

  const asOfIso = toDateIso || todayIso();

  const report = useMemo(() => {
    if (!activeCompany) return null;
    return buildReceivablesPayablesReport({
      kind,
      groups,
      ledgers,
      vouchers,
      entries,
      billRefs,
      asOfDateIso: asOfIso,
      booksBeginIso: activeCompany.booksBeginIso,
      bucketBoundaries: ageingBoundaries,
    });
  }, [
    activeCompany,
    ageingBoundaries,
    asOfIso,
    billRefs,
    entries,
    groups,
    kind,
    ledgers,
    vouchers,
  ]);

  const titleKey =
    kind === 'receivables'
      ? 'financialReports.receivables.title'
      : 'financialReports.payables.title';
  const subtitleKey =
    kind === 'receivables'
      ? 'financialReports.receivables.subtitle'
      : 'financialReports.payables.subtitle';

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t(titleKey)}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const handleExportExcel = async () => {
    if (!report) return;
    const wb = await buildReceivablesPayablesWorkbook(report, buildExcelMeta(t(titleKey)));
    await downloadWorkbook(wb, `hisaabpro-${kind}.xlsx`);
  };

  const toggleParty = (ledgerId: string) => {
    setExpandedParties((prev) => ({ ...prev, [ledgerId]: !prev[ledgerId] }));
  };

  const settlePath = kind === 'receivables' ? '/vouchers/receipt' : '/vouchers/payment';

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t(titleKey)}</h1>
          <p className="page-subtitle">{t(subtitleKey)}</p>
        </div>
      </div>

      <ReportToolbar
        companyName={activeCompany?.name ?? ''}
        reportTitle={t(titleKey)}
        activeFy={activeFy}
        fromDateIso={fromDateIso}
        toDateIso={toDateIso}
        onChangeRange={setDateRange}
        onExportExcel={handleExportExcel}
      />

      {loading || !report ? (
        <p className="page-subtitle">{t('financialReports.loading')}</p>
      ) : (
        <>
          <div className="toolbar-row no-print" style={{ marginBottom: 12 }}>
            <div className="segmented-group" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'ageing'}
                className={`segment-btn${tab === 'ageing' ? ' is-active' : ''}`}
                onClick={() => {
                  setTab('ageing');
                }}
                data-testid={`${kind}-tab-ageing`}
              >
                {t('outstanding.tabs.partyAgeing')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'bills'}
                className={`segment-btn${tab === 'bills' ? ' is-active' : ''}`}
                onClick={() => {
                  setTab('bills');
                }}
                data-testid={`${kind}-tab-bills`}
              >
                {t('outstanding.tabs.billWise')} ({report.allBills.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'overdue'}
                className={`segment-btn${tab === 'overdue' ? ' is-active' : ''}`}
                onClick={() => {
                  setTab('overdue');
                }}
                data-testid={`${kind}-tab-overdue`}
              >
                {t('outstanding.tabs.overdue')} ({report.overdueBills.length})
              </button>
            </div>

            <button type="button" className="btn-link" onClick={() => void navigate('/settings')}>
              {t('outstanding.customizeBucketsLink')}
            </button>
          </div>

          <div
            className={`opening-summary-banner ${report.matchesLedgerTotal ? 'is-balanced' : 'is-warning'}`}
            style={{ marginBottom: 14 }}
            data-testid={`${kind}-reconcile-banner`}
          >
            <div className="opening-summary-row">
              <span>
                {t('outstanding.asOfDate', { date: formatDisplayDate(report.asOfDateIso) })}
              </span>
              <span>
                {t('outstanding.totalOutstanding')}:{' '}
                <strong data-testid={`${kind}-grand-total`}>
                  {formatINR(report.grandTotal.amountPaise, { side: report.grandTotal.side })}
                </strong>
              </span>
              <span>
                {t('outstanding.ledgerControlTotal')}:{' '}
                <strong data-testid={`${kind}-ledger-total`}>
                  {formatINR(report.totalLedgerBalance.amountPaise, {
                    side: report.totalLedgerBalance.side,
                  })}
                </strong>
              </span>
            </div>
          </div>

          {tab === 'ageing' && (
            <div className="table-scroll">
              <table className="data-table" data-testid={`${kind}-ageing-table`}>
                <thead>
                  <tr>
                    <th>{t('outstanding.colParty')}</th>
                    {report.buckets.map((b) => (
                      <th key={b.index} className="num-col">
                        {t('outstanding.bucketDays', { label: b.label })}
                      </th>
                    ))}
                    <th className="num-col">{t('outstanding.colOverdue')}</th>
                    <th className="num-col">{t('financialReports.colClosing')}</th>
                    <th className="no-print">{t('outstanding.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.parties.length === 0 ? (
                    <tr>
                      <td colSpan={4 + report.buckets.length} className="empty-state">
                        {t('outstanding.empty')}
                      </td>
                    </tr>
                  ) : (
                    report.parties.map((party) => {
                      const isExpanded = Boolean(expandedParties[party.ledger.id]);
                      return (
                        <Fragment key={party.ledger.id}>
                          <tr data-testid={`party-row-${party.ledger.name}`}>
                            <td>
                              <button
                                type="button"
                                className="btn-link"
                                onClick={() => {
                                  toggleParty(party.ledger.id);
                                }}
                              >
                                {isExpanded ? '▼' : '▶'} {party.ledger.name}
                              </button>
                            </td>
                            {party.bucketSignedPaise.map((signedVal, bi) => {
                              const absVal = Math.abs(signedVal);
                              const side = signedVal >= 0 ? 'Dr' : 'Cr';
                              return (
                                <td key={bi} className="num-col">
                                  {absVal === 0 ? '—' : formatINR(absVal, { side })}
                                </td>
                              );
                            })}
                            <td className="num-col">
                              {party.overduePaise > 0 ? (
                                <span className="status-chip is-gold">
                                  {formatINR(party.overduePaise, { side: party.overdueSide })}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="num-col">
                              <strong>
                                {formatINR(party.netOutstanding.amountPaise, {
                                  side: party.netOutstanding.side,
                                })}
                              </strong>
                            </td>
                            <td className="no-print">
                              <div className="toolbar-actions">
                                <button
                                  type="button"
                                  className="btn-link"
                                  onClick={() =>
                                    void navigate(
                                      `/reports/party-statement?ledgerId=${encodeURIComponent(party.ledger.id)}`
                                    )
                                  }
                                >
                                  {t('outstanding.statementBtn')}
                                </button>
                                <button
                                  type="button"
                                  className="btn-link"
                                  onClick={() =>
                                    void navigate(
                                      `${settlePath}?partyId=${encodeURIComponent(party.ledger.id)}`
                                    )
                                  }
                                >
                                  {t('outstanding.settleBtn')}
                                </button>
                              </div>
                            </td>
                          </tr>
                          {isExpanded &&
                            party.bills.map((bill, idx) => (
                              <tr
                                key={`${party.ledger.id}_${bill.refName}_${String(idx)}`}
                                className="tb-ledger-subrow"
                              >
                                <td style={{ paddingLeft: 28 }}>
                                  {bill.refName} ({bill.type}) —{' '}
                                  {formatDisplayDate(bill.billDateIso)}
                                  {' • '}
                                  {t('billWise.dueShort', {
                                    date: formatDisplayDate(bill.dueDateIso),
                                  })}
                                </td>
                                <td colSpan={report.buckets.length} className="num-col">
                                  {t('outstanding.ageDaysLabel', { days: bill.ageDays })}
                                </td>
                                <td className="num-col">
                                  {bill.isOverdue
                                    ? t('outstanding.overdueDaysBadge', { days: bill.overdueDays })
                                    : '—'}
                                </td>
                                <td className="num-col">
                                  {formatINR(bill.pendingPaise, { side: bill.pendingSide })}
                                </td>
                                <td className="no-print" />
                              </tr>
                            ))}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
                <tfoot>
                  <tr className="report-total-row">
                    <td>
                      <strong>{t('financialReports.total')}</strong>
                    </td>
                    {report.bucketTotalsSignedPaise.map((tot, idx) => {
                      const absVal = Math.abs(tot);
                      const side = tot >= 0 ? 'Dr' : 'Cr';
                      return (
                        <td key={idx} className="num-col">
                          <strong>{absVal === 0 ? '—' : formatINR(absVal, { side })}</strong>
                        </td>
                      );
                    })}
                    <td />
                    <td className="num-col">
                      <strong>
                        {formatINR(report.grandTotal.amountPaise, {
                          side: report.grandTotal.side,
                        })}
                      </strong>
                    </td>
                    <td className="no-print" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {(tab === 'bills' || tab === 'overdue') && (
            <div className="table-scroll">
              <table className="data-table" data-testid={`${kind}-bills-table`}>
                <thead>
                  <tr>
                    <th>{t('outstanding.colBillDate')}</th>
                    <th>{t('outstanding.colRef')}</th>
                    <th>{t('outstanding.colParty')}</th>
                    <th>{t('outstanding.colDueDate')}</th>
                    <th className="num-col">{t('outstanding.colAge')}</th>
                    <th className="num-col">{t('outstanding.colPending')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(tab === 'overdue' ? report.overdueBills : report.allBills).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-state">
                        {t('outstanding.empty')}
                      </td>
                    </tr>
                  ) : (
                    (tab === 'overdue' ? report.overdueBills : report.allBills).map((bill, idx) => (
                      <tr key={`${bill.ledgerId}_${bill.refName}_${String(idx)}`}>
                        <td>{formatDisplayDate(bill.billDateIso)}</td>
                        <td>
                          <strong>{bill.refName}</strong> ({bill.type})
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-link"
                            onClick={() =>
                              void navigate(
                                `/reports/party-statement?ledgerId=${encodeURIComponent(bill.ledgerId)}`
                              )
                            }
                          >
                            {bill.ledgerName}
                          </button>
                        </td>
                        <td>
                          {formatDisplayDate(bill.dueDateIso)}
                          {bill.isOverdue && (
                            <span className="status-chip is-gold" style={{ marginLeft: 6 }}>
                              {t('outstanding.overdueDaysBadge', { days: bill.overdueDays })}
                            </span>
                          )}
                        </td>
                        <td className="num-col">
                          {t('outstanding.ageDaysLabel', { days: bill.ageDays })}
                        </td>
                        <td className="num-col">
                          <strong>
                            {formatINR(bill.pendingPaise, { side: bill.pendingSide })}
                          </strong>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
