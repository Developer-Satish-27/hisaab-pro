import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, Sparkles, X } from 'lucide-react';
import { isBankGroup } from '../../accounting/balances';
import {
  buildBankReconciliationReport,
  suggestBankMatches,
  type BankMatchSuggestion,
  type BankStatementLine,
} from '../../accounting/brs';
import type { BalanceSide } from '../../accounting/types';
import { formatDisplayDate, isValidIsoDate, todayIso } from '../../core/dates';
import { formatINR, toPaise } from '../../core/money';
import { updateBankReconciliationDates } from '../../data/repositories';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

type BrsFilter = 'all' | 'unreconciled' | 'reconciled';

function parseStatementLinesText(raw: string): BankStatementLine[] {
  const out: BankStatementLine[] = [];
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  lines.forEach((line, idx) => {
    const parts = line.split(',').map((p) => p.trim());
    const dateIso = parts[0] ?? '';
    const amountRaw = parts[1] ?? '';
    const sideRaw = (parts[2] ?? 'Dr').toLowerCase();
    const refNo = parts[3] ?? '';
    const desc = parts[4] ?? '';
    if (!isValidIsoDate(dateIso) || !amountRaw) return;
    try {
      const amountPaise = toPaise(amountRaw);
      if (amountPaise <= 0) return;
      const bookSide: BalanceSide = sideRaw === 'cr' ? 'Cr' : 'Dr';
      out.push({
        id: `stmt_${String(idx)}`,
        dateIso,
        amountPaise,
        bookSide,
        referenceNo: refNo || undefined,
        description: desc || refNo || 'Statement line',
      });
    } catch {
      // Skip malformed line
    }
  });
  return out;
}

export function BankReconciliationPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const formatError = useDomainErrorMessage();
  const {
    activeCompany,
    companyLoading,
    openWizard,
    loading,
    activeFy,
    groups,
    ledgers,
    voucherTypes,
    vouchers,
    entries,
    fromDateIso,
    toDateIso,
    setDateRange,
    reload,
  } = useReportData();

  const bankLedgers = useMemo(
    () =>
      ledgers
        .filter((l) => !l.isDeleted && isBankGroup(l.groupId, groups))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [groups, ledgers]
  );

  const [selectedBankId, setSelectedBankId] = useState('');
  const [filter, setFilter] = useState<BrsFilter>('all');
  const [draftDates, setDraftDates] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [statementText, setStatementText] = useState('');
  const [suggestions, setSuggestions] = useState<BankMatchSuggestion[]>([]);

  useEffect(() => {
    if (bankLedgers.length === 0) return;
    if (!selectedBankId || !bankLedgers.some((l) => l.id === selectedBankId)) {
      setSelectedBankId(bankLedgers[0]?.id ?? '');
    }
  }, [bankLedgers, selectedBankId]);

  const selectedBank = useMemo(
    () => bankLedgers.find((l) => l.id === selectedBankId) ?? null,
    [bankLedgers, selectedBankId]
  );

  const ledgersById = useMemo(() => new Map(ledgers.map((l) => [l.id, l])), [ledgers]);

  const report = useMemo(() => {
    if (!selectedBank) return null;
    return buildBankReconciliationReport({
      ledger: selectedBank,
      groups,
      ledgersById,
      voucherTypes,
      vouchers,
      entries,
      fromDateIso: fromDateIso || activeCompany?.fyStartIso || todayIso(),
      toDateIso: toDateIso || todayIso(),
    });
  }, [
    activeCompany?.fyStartIso,
    entries,
    fromDateIso,
    groups,
    ledgersById,
    selectedBank,
    toDateIso,
    voucherTypes,
    vouchers,
  ]);

  // Sync draft bank dates whenever underlying entries or selected bank reload
  useEffect(() => {
    if (!report) return;
    const map: Record<string, string> = {};
    for (const row of report.entries) {
      map[row.entryId] = row.bankDateIso ?? '';
    }
    setDraftDates(map);
    setSuggestions([]);
  }, [report]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('brs.title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const handleSaveReconciliation = async () => {
    if (!activeCompany || !report) return;
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const updates = report.entries
        .filter((row) => (draftDates[row.entryId] ?? '') !== (row.bankDateIso ?? ''))
        .map((row) => ({
          entryId: row.entryId,
          bankDateIso: draftDates[row.entryId]?.trim() || null,
        }));

      const count = await updateBankReconciliationDates(activeCompany.dbName, updates);
      await reload();
      setStatusMessage(t('brs.savedNotice', { count }));
    } catch (err) {
      setErrorMessage(formatError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRunAutoMatch = () => {
    if (!report) return;
    const lines = parseStatementLinesText(statementText);
    const matched = suggestBankMatches({
      unreconciledEntries: report.unreconciledEntries,
      statementLines: lines,
      dateWindowDays: 5,
    });
    setSuggestions(matched);
  };

  const handleApplySuggestions = () => {
    if (suggestions.length === 0) return;
    setDraftDates((prev) => {
      const next = { ...prev };
      for (const s of suggestions) {
        next[s.entryId] = s.bankDateIso;
      }
      return next;
    });
    setStatusMessage(t('brs.appliedSuggestions', { count: suggestions.length }));
  };

  const visibleEntries = (report?.entries ?? []).filter((row) => {
    if (filter === 'unreconciled') return !row.isReconciledAsOf;
    if (filter === 'reconciled') return row.isReconciledAsOf;
    return true;
  });

  const absDiff = Math.abs(report?.differenceSignedPaise ?? 0);
  const diffSide = (report?.differenceSignedPaise ?? 0) >= 0 ? 'Dr' : 'Cr';

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('brs.title')}</h1>
          <p className="page-subtitle">{t('brs.subtitle')}</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void navigate('/utilities/import-export?kind=bank_statement')}
          data-testid="brs-import-statement-btn"
        >
          <span>{t('brs.importStatementBtn')}</span>
        </button>
      </div>

      <ReportToolbar
        companyName={activeCompany?.name ?? ''}
        reportTitle={t('brs.title')}
        activeFy={activeFy}
        fromDateIso={fromDateIso}
        toDateIso={toDateIso}
        onChangeRange={setDateRange}
      />

      {bankLedgers.length === 0 ? (
        <div className="warning-banner">
          {t('brs.noBankLedgers')}{' '}
          <button type="button" className="btn-link" onClick={() => void navigate('/masters')}>
            {t('nav.masters')}
          </button>
        </div>
      ) : (
        <>
          <div className="filter-bar no-print" style={{ marginBottom: 14 }}>
            <label className="form-field" style={{ flex: '1 1 240px' }}>
              <span>{t('financialReports.cashBank.selectAccount')}</span>
              <select
                value={selectedBankId}
                onChange={(e) => {
                  setSelectedBankId(e.target.value);
                }}
                data-testid="brs-bank-select"
              >
                {bankLedgers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="segmented-group" role="tablist" style={{ alignSelf: 'flex-end' }}>
              {(['all', 'unreconciled', 'reconciled'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={filter === mode}
                  className={`segment-btn${filter === mode ? ' is-active' : ''}`}
                  onClick={() => {
                    setFilter(mode);
                  }}
                  data-testid={`brs-filter-${mode}`}
                >
                  {t(`brs.filters.${mode}`)}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="icon-btn is-primary"
              disabled={saving}
              onClick={() => void handleSaveReconciliation()}
              style={{ alignSelf: 'flex-end' }}
              data-testid="brs-save-btn"
            >
              <Check size={16} aria-hidden="true" />
              <span>{t('brs.saveDatesBtn')}</span>
            </button>
          </div>

          {errorMessage && (
            <div className="error-banner" role="alert" style={{ marginBottom: 12 }}>
              {errorMessage}
            </div>
          )}
          {statusMessage && (
            <div
              className="placeholder-banner"
              role="status"
              style={{ marginBottom: 12 }}
              data-testid="brs-status-banner"
            >
              {statusMessage}
            </div>
          )}

          {loading || !report ? (
            <p className="page-subtitle">{t('financialReports.loading')}</p>
          ) : (
            <>
              <div className="brs-summary-grid" data-testid="brs-summary-card">
                <div className="brs-stat-box">
                  <span className="ledger-alias">{t('brs.bookBalance')}</span>
                  <strong data-testid="brs-book-balance">
                    {formatINR(report.bookBalance.amountPaise, { side: report.bookBalance.side })}
                  </strong>
                </div>
                <div className="brs-stat-box">
                  <span className="ledger-alias">{t('brs.unreconciledDr')}</span>
                  <strong data-testid="brs-unrec-dr">
                    {formatINR(report.unreconciledDrPaise)}
                  </strong>
                </div>
                <div className="brs-stat-box">
                  <span className="ledger-alias">{t('brs.unreconciledCr')}</span>
                  <strong data-testid="brs-unrec-cr">
                    {formatINR(report.unreconciledCrPaise)}
                  </strong>
                </div>
                <div className="brs-stat-box">
                  <span className="ledger-alias">{t('brs.bankBalance')}</span>
                  <strong data-testid="brs-bank-balance">
                    {formatINR(report.bankBalance.amountPaise, { side: report.bankBalance.side })}
                  </strong>
                </div>
              </div>

              <div
                className={`opening-summary-banner ${report.isDifferenceExplained ? 'is-balanced' : 'is-warning'}`}
                style={{ marginBottom: 14 }}
                data-testid="brs-diff-banner"
              >
                <div className="opening-summary-row">
                  <span>
                    {t('brs.differenceLabel')}:{' '}
                    <strong data-testid="brs-diff-amount">
                      {formatINR(absDiff, { side: diffSide })}
                    </strong>
                  </span>
                  <span>
                    {t('brs.unreconciledCount', { count: report.unreconciledEntries.length })}
                  </span>
                  <span>
                    {report.isDifferenceExplained
                      ? t('brs.diffExplainedOk')
                      : t('brs.diffMismatch')}
                  </span>
                </div>
              </div>

              <div className="table-scroll" style={{ marginBottom: 16 }}>
                <table className="data-table" data-testid="brs-entries-table">
                  <thead>
                    <tr>
                      <th>{t('ledgerVouchers.colDate')}</th>
                      <th>{t('ledgerVouchers.colParticulars')}</th>
                      <th>{t('ledgerVouchers.colType')}</th>
                      <th>{t('ledgerVouchers.colVoucherNo')}</th>
                      <th className="num-col">{t('ledgerVouchers.colDr')}</th>
                      <th className="num-col">{t('ledgerVouchers.colCr')}</th>
                      <th>{t('brs.bankDateLabel')}</th>
                      <th className="no-print">{t('brs.statusLabel')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEntries.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="empty-state">
                          {t('brs.empty')}
                        </td>
                      </tr>
                    ) : (
                      visibleEntries.map((row) => {
                        const draftVal = draftDates[row.entryId] ?? '';
                        return (
                          <tr key={row.entryId} data-testid={`brs-row-${row.voucherNumber}`}>
                            <td>{formatDisplayDate(row.voucherDateIso)}</td>
                            <td>
                              <strong>{row.particulars}</strong>
                              {row.referenceNo && (
                                <div className="ledger-alias">Ref: {row.referenceNo}</div>
                              )}
                            </td>
                            <td>{row.voucherTypeName}</td>
                            <td>
                              <button
                                type="button"
                                className="btn-link"
                                onClick={() => void navigate(`/vouchers/edit/${row.voucherId}`)}
                              >
                                {row.voucherNumber}
                              </button>
                            </td>
                            <td className="num-col">
                              {row.side === 'Dr' ? formatINR(row.amountPaise) : '—'}
                            </td>
                            <td className="num-col">
                              {row.side === 'Cr' ? formatINR(row.amountPaise) : '—'}
                            </td>
                            <td>
                              <input
                                type="date"
                                value={draftVal}
                                onChange={(e) => {
                                  const nextDate = e.target.value;
                                  setDraftDates((prev) => ({
                                    ...prev,
                                    [row.entryId]: nextDate,
                                  }));
                                }}
                                data-testid={`brs-date-${row.voucherNumber}`}
                              />
                            </td>
                            <td className="no-print">
                              {draftVal ? (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  onClick={() => {
                                    setDraftDates((prev) => ({ ...prev, [row.entryId]: '' }));
                                  }}
                                  title={t('brs.clearDateBtn')}
                                  data-testid={`brs-toggle-${row.voucherNumber}`}
                                >
                                  <X size={14} aria-hidden="true" />
                                  <span>{t('brs.reconciledBadge')}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  onClick={() => {
                                    setDraftDates((prev) => ({
                                      ...prev,
                                      [row.entryId]: row.voucherDateIso,
                                    }));
                                  }}
                                  data-testid={`brs-toggle-${row.voucherNumber}`}
                                >
                                  <Check size={14} aria-hidden="true" />
                                  <span>{t('brs.markReconciledBtn')}</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <section className="no-print brs-automatch-box">
                <div className="toolbar-row" style={{ marginBottom: 8 }}>
                  <div>
                    <h2 className="section-title">{t('brs.autoMatchTitle')}</h2>
                    <p className="ledger-alias">{t('brs.autoMatchSubtitle')}</p>
                  </div>
                  <div className="toolbar-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={handleRunAutoMatch}
                      data-testid="brs-automatch-btn"
                    >
                      <Sparkles size={15} aria-hidden="true" />
                      <span>{t('brs.findMatchesBtn')}</span>
                    </button>
                    {suggestions.length > 0 && (
                      <button
                        type="button"
                        className="icon-btn is-primary"
                        onClick={handleApplySuggestions}
                        data-testid="brs-apply-matches-btn"
                      >
                        {t('brs.applyMatchesBtn', { count: suggestions.length })}
                      </button>
                    )}
                  </div>
                </div>

                <label className="form-field">
                  <span>{t('brs.statementPasteLabel')}</span>
                  <textarea
                    rows={3}
                    value={statementText}
                    onChange={(e) => {
                      setStatementText(e.target.value);
                    }}
                    placeholder="2026-04-05, 5000, Dr, CHQ-101, Customer NEFT"
                    data-testid="brs-statement-input"
                  />
                </label>

                {suggestions.length > 0 && (
                  <ul
                    className="audit-list"
                    style={{ marginTop: 10 }}
                    data-testid="brs-matches-list"
                  >
                    {suggestions.map((s) => (
                      <li key={`${s.statementLineId}_${s.entryId}`} className="audit-item">
                        <strong>{s.voucherNumber}</strong> → {formatDisplayDate(s.bankDateIso)} •{' '}
                        {formatINR(s.amountPaise, { side: s.side })} ({s.dayDiff}d)
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
