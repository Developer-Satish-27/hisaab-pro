import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { buildTrialBalance } from '../../accounting/reports/trialBalance';
import type { GroupAmountSummary } from '../../accounting/reports/types';
import { formatINR } from '../../core/money';
import { buildTrialBalanceWorkbook, downloadWorkbook } from '../import-export/excelExport';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

function formatSignedBalance(signedPaise: number): string {
  if (signedPaise === 0) return formatINR(0);
  return signedPaise > 0
    ? formatINR(signedPaise, { side: 'Dr' })
    : formatINR(-signedPaise, { side: 'Cr' });
}

function nodeHasActivity(node: GroupAmountSummary): boolean {
  return (
    node.openingSignedPaise !== 0 ||
    node.periodDrPaise !== 0 ||
    node.periodCrPaise !== 0 ||
    node.closingSignedPaise !== 0 ||
    node.ledgers.length > 0 ||
    node.children.some(nodeHasActivity)
  );
}

export function TrialBalancePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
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

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const { report, computeMs } = useMemo(() => {
    const t0 = performance.now();
    const res = buildTrialBalance(
      { groups, ledgers, vouchers, entries },
      { fromDateIso, toDateIso, booksBeginIso: activeCompany?.booksBeginIso }
    );
    const ms = Math.round(performance.now() - t0);
    return { report: res, computeMs: ms };
  }, [activeCompany?.booksBeginIso, entries, fromDateIso, groups, ledgers, toDateIso, vouchers]);

  useEffect(() => {
    if (!report.isClosingBalanced) {
      console.error('Trial Balance mismatch detected', {
        totalClosingDrPaise: report.totalClosingDrPaise,
        totalClosingCrPaise: report.totalClosingCrPaise,
        totalPeriodDrPaise: report.totalPeriodDrPaise,
        totalPeriodCrPaise: report.totalPeriodCrPaise,
      });
    }
  }, [
    report.isClosingBalanced,
    report.totalClosingCrPaise,
    report.totalClosingDrPaise,
    report.totalPeriodCrPaise,
    report.totalPeriodDrPaise,
  ]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('financialReports.trialBalance.title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.id] = true;
    setExpandedIds(next);
  };

  const collapseAll = () => {
    setExpandedIds({});
  };

  const renderGroupRows = (node: GroupAmountSummary, depth: number): React.ReactNode[] => {
    if (!nodeHasActivity(node)) return [];
    const expanded = Boolean(expandedIds[node.group.id]);
    const hasDetails = node.children.some(nodeHasActivity) || node.ledgers.length > 0;
    const rows: React.ReactNode[] = [];

    rows.push(
      <tr key={node.group.id} className={depth === 0 ? 'tb-primary-row' : 'tb-subgroup-row'}>
        <td style={{ paddingLeft: `${String(12 + depth * 20)}px` }}>
          <div className="tb-name-cell">
            {hasDetails ? (
              <button
                type="button"
                className="tree-toggle-btn no-print"
                onClick={() => {
                  setExpandedIds((prev) => ({
                    ...prev,
                    [node.group.id]: !prev[node.group.id],
                  }));
                }}
                aria-expanded={expanded}
                aria-label={node.group.name}
                data-testid={`tb-toggle-${node.group.name}`}
              >
                {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>
            ) : (
              <span className="tree-toggle-spacer" />
            )}
            <button
              type="button"
              className="link-btn"
              onClick={() =>
                void navigate(
                  `/reports/group-summary/${node.group.id}?from=${fromDateIso}&to=${toDateIso}`
                )
              }
            >
              <strong>{node.group.name}</strong>
            </button>
          </div>
        </td>
        <td className="num-col">{formatSignedBalance(node.openingSignedPaise)}</td>
        <td className="num-col">{formatINR(node.periodDrPaise)}</td>
        <td className="num-col">{formatINR(node.periodCrPaise)}</td>
        <td className="num-col">
          <strong>{formatSignedBalance(node.closingSignedPaise)}</strong>
        </td>
      </tr>
    );

    if (expanded) {
      for (const child of node.children) {
        rows.push(...renderGroupRows(child, depth + 1));
      }
      for (const l of node.ledgers) {
        rows.push(
          <tr
            key={l.ledger.id}
            className="report-clickable-row"
            onClick={() =>
              void navigate(
                `/reports/ledger-vouchers?ledgerId=${l.ledger.id}&from=${fromDateIso}&to=${toDateIso}`
              )
            }
            data-testid={`tb-ledger-${l.ledger.name}`}
          >
            <td style={{ paddingLeft: `${String(36 + (depth + 1) * 18)}px` }}>{l.ledger.name}</td>
            <td className="num-col">
              {formatINR(l.opening.amountPaise, { side: l.opening.side })}
            </td>
            <td className="num-col">{formatINR(l.periodDrPaise)}</td>
            <td className="num-col">{formatINR(l.periodCrPaise)}</td>
            <td className="num-col">
              {formatINR(l.closing.amountPaise, { side: l.closing.side })}
            </td>
          </tr>
        );
      }
    }

    return rows;
  };

  return (
    <div className="page-card">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">{t('financialReports.trialBalance.title')}</h1>
          <p className="page-subtitle">{t('financialReports.trialBalance.subtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="icon-btn" onClick={expandAll}>
            {t('financialReports.expandAll')}
          </button>
          <button type="button" className="icon-btn" onClick={collapseAll}>
            {t('financialReports.collapseAll')}
          </button>
        </div>
      </div>

      {activeCompany && (
        <ReportToolbar
          companyName={activeCompany.name}
          reportTitle={t('financialReports.trialBalance.title')}
          fromDateIso={fromDateIso}
          toDateIso={toDateIso}
          activeFy={activeFy}
          onChangeRange={setDateRange}
          computeMs={computeMs}
          onExportExcel={async () => {
            const wb = await buildTrialBalanceWorkbook(
              report,
              buildExcelMeta(t('financialReports.trialBalance.title'))
            );
            await downloadWorkbook(wb, 'hisaabpro-trial-balance.xlsx');
          }}
        />
      )}

      {!report.isClosingBalanced ? (
        <div
          className="error-banner"
          role="alert"
          style={{ marginBottom: 12 }}
          data-testid="tb-balance-error"
        >
          {t('financialReports.trialBalance.unbalancedError', {
            dr: formatINR(report.totalClosingDrPaise),
            cr: formatINR(report.totalClosingCrPaise),
          })}
        </div>
      ) : (
        <div
          className="opening-summary-banner is-balanced"
          style={{ marginBottom: 12 }}
          data-testid="tb-balance-ok"
        >
          {t('financialReports.trialBalance.balanced')}
        </div>
      )}

      {report.openingDifference.differenceSide && (
        <div className="warning-banner" style={{ marginBottom: 12 }}>
          {t('financialReports.trialBalance.openingDiffWarning', {
            amount: formatINR(report.openingDifference.differencePaise),
            side: report.openingDifference.differenceSide,
          })}
        </div>
      )}

      <div className="report-table-wrap">
        <table className="report-table" data-testid="trial-balance-table">
          <thead>
            <tr>
              <th>{t('financialReports.colParticulars')}</th>
              <th className="num-col">{t('financialReports.colOpening')}</th>
              <th className="num-col">{t('financialReports.colDebit')}</th>
              <th className="num-col">{t('financialReports.colCredit')}</th>
              <th className="num-col">{t('financialReports.colClosing')}</th>
            </tr>
          </thead>
          <tbody>{report.rows.flatMap((root) => renderGroupRows(root, 0))}</tbody>
          <tfoot>
            <tr className="tb-total-row">
              <td>
                <strong>{t('financialReports.total')}</strong>
              </td>
              <td className="num-col">
                <strong>
                  {formatINR(report.totalOpeningDrPaise)} Dr /{' '}
                  {formatINR(report.totalOpeningCrPaise)} Cr
                </strong>
              </td>
              <td className="num-col">
                <strong>{formatINR(report.totalPeriodDrPaise)}</strong>
              </td>
              <td className="num-col">
                <strong>{formatINR(report.totalPeriodCrPaise)}</strong>
              </td>
              <td className="num-col">
                <strong data-testid="tb-total-closing">
                  {formatINR(report.totalClosingDrPaise)} Dr /{' '}
                  {formatINR(report.totalClosingCrPaise)} Cr
                </strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
