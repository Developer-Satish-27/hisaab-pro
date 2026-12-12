import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { buildGroupSummary } from '../../accounting/reports/groupSummary';
import { formatINR } from '../../core/money';
import { buildGroupSummaryWorkbook, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

function formatSigned(paise: number): string {
  if (paise === 0) return formatINR(0);
  return paise > 0 ? formatINR(paise, { side: 'Dr' }) : formatINR(-paise, { side: 'Cr' });
}

export function GroupSummaryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { groupId } = useParams<{ groupId?: string }>();
  const {
    activeCompany,
    companyLoading,
    openWizard,
    activeFy,
    groups,
    ledgers,
    vouchers,
    entries,
    fromDateIso,
    toDateIso,
    setDateRange,
    buildExcelMeta,
  } = useReportData();

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => a.name.localeCompare(b.name)),
    [groups]
  );

  const selectedGroupId =
    (groupId && groups.some((g) => g.id === groupId) ? groupId : undefined) ??
    (groups.some((g) => g.id === DEFAULT_GROUP_IDS.CURRENT_ASSETS)
      ? DEFAULT_GROUP_IDS.CURRENT_ASSETS
      : (sortedGroups[0]?.id ?? ''));

  const summary = useMemo(() => {
    if (!selectedGroupId || groups.length === 0) return null;
    return buildGroupSummary(
      selectedGroupId,
      { groups, ledgers, vouchers, entries },
      { fromDateIso, toDateIso }
    );
  }, [entries, fromDateIso, groups, ledgers, selectedGroupId, toDateIso, vouchers]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('financialReports.groupSummary.title')}</h1>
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
          <h1 className="page-title">
            {summary
              ? `${t('financialReports.groupSummary.title')}: ${summary.group.name}`
              : t('financialReports.groupSummary.title')}
          </h1>
          <p className="page-subtitle">{t('financialReports.groupSummary.subtitle')}</p>
        </div>
      </div>

      {activeCompany && (
        <ReportToolbar
          companyName={activeCompany.name}
          reportTitle={`${t('financialReports.groupSummary.title')} — ${summary?.group.name ?? ''}`}
          fromDateIso={fromDateIso}
          toDateIso={toDateIso}
          activeFy={activeFy}
          onChangeRange={setDateRange}
          onExportExcel={async () => {
            if (!summary) return;
            const wb = await buildGroupSummaryWorkbook(
              summary,
              buildExcelMeta(`${t('financialReports.groupSummary.title')} — ${summary.group.name}`)
            );
            await downloadWorkbook(wb, 'hisaabpro-group-summary.xlsx');
          }}
        />
      )}

      <div className="filter-bar no-print" style={{ marginBottom: 14 }}>
        <label className="form-field" style={{ minWidth: 260 }}>
          <span>{t('financialReports.groupSummary.selectGroup')}</span>
          <select
            value={selectedGroupId}
            onChange={(e) => {
              void navigate(
                `/reports/group-summary/${e.target.value}?from=${fromDateIso}&to=${toDateIso}`
              );
            }}
            data-testid="group-summary-select"
          >
            {sortedGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {summary && summary.ancestors.length > 0 && (
        <div className="toolbar-actions no-print" style={{ marginBottom: 10 }}>
          {summary.ancestors.map((anc) => (
            <button
              key={anc.id}
              type="button"
              className="status-chip"
              onClick={() => {
                void navigate(
                  `/reports/group-summary/${anc.id}?from=${fromDateIso}&to=${toDateIso}`
                );
              }}
            >
              {anc.name} →
            </button>
          ))}
          <span className="status-chip is-accent">{summary.group.name}</span>
        </div>
      )}

      {summary && (
        <div className="report-table-wrap">
          <table className="report-table" data-testid="group-summary-table">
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
              {summary.subGroups.map((sg) => (
                <tr
                  key={sg.group.id}
                  className="report-clickable-row"
                  onClick={() =>
                    void navigate(
                      `/reports/group-summary/${sg.group.id}?from=${fromDateIso}&to=${toDateIso}`
                    )
                  }
                  data-testid={`gs-subgroup-${sg.group.name}`}
                >
                  <td>
                    <strong>{sg.group.name}</strong>{' '}
                    <span className="status-chip">
                      {t('financialReports.groupSummary.subGroupBadge')}
                    </span>
                  </td>
                  <td className="num-col">{formatSigned(sg.openingSignedPaise)}</td>
                  <td className="num-col">{formatINR(sg.periodDrPaise)}</td>
                  <td className="num-col">{formatINR(sg.periodCrPaise)}</td>
                  <td className="num-col">
                    <strong>{formatSigned(sg.closingSignedPaise)}</strong>
                  </td>
                </tr>
              ))}
              {summary.ledgers.map((l) => (
                <tr
                  key={l.ledger.id}
                  className="report-clickable-row"
                  onClick={() =>
                    void navigate(
                      `/reports/ledger-vouchers?ledgerId=${l.ledger.id}&from=${fromDateIso}&to=${toDateIso}`
                    )
                  }
                  data-testid={`gs-ledger-${l.ledger.name}`}
                >
                  <td>
                    {l.ledger.name}{' '}
                    <span className="status-chip is-muted">
                      {t('financialReports.groupSummary.ledgerBadge')}
                    </span>
                  </td>
                  <td className="num-col">
                    {formatINR(l.opening.amountPaise, { side: l.opening.side })}
                  </td>
                  <td className="num-col">{formatINR(l.periodDrPaise)}</td>
                  <td className="num-col">{formatINR(l.periodCrPaise)}</td>
                  <td className="num-col">
                    {formatINR(l.closing.amountPaise, { side: l.closing.side })}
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
                    {formatINR(summary.opening.amountPaise, { side: summary.opening.side })}
                  </strong>
                </td>
                <td className="num-col">
                  <strong>{formatINR(summary.periodDrPaise)}</strong>
                </td>
                <td className="num-col">
                  <strong>{formatINR(summary.periodCrPaise)}</strong>
                </td>
                <td className="num-col">
                  <strong>
                    {formatINR(summary.closing.amountPaise, { side: summary.closing.side })}
                  </strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
