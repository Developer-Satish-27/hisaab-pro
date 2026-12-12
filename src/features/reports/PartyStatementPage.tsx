import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Printer, Share2 } from 'lucide-react';
import { isPartyGroup, runningBalance } from '../../accounting/balances';
import { listOpenBillsForLedger } from '../../accounting/bills';
import { formatDisplayDate, todayIso } from '../../core/dates';
import { formatINR } from '../../core/money';
import { ReportToolbar } from './ReportToolbar';
import { useReportData } from './useReportData';

export function PartyStatementPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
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
    billRefs,
    fromDateIso,
    toDateIso,
    setDateRange,
  } = useReportData();

  const [partyOnly, setPartyOnly] = useState(true);
  const [selectedLedgerId, setSelectedLedgerId] = useState<string>(
    () => searchParams.get('ledgerId') ?? ''
  );
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const selectableLedgers = useMemo(() => {
    const active = ledgers.filter((l) => !l.isDeleted);
    const filtered = partyOnly ? active.filter((l) => isPartyGroup(l.groupId, groups)) : active;
    return filtered.sort((a, b) => a.name.localeCompare(b.name));
  }, [groups, ledgers, partyOnly]);

  useEffect(() => {
    if (selectableLedgers.length === 0) return;
    if (!selectedLedgerId || !selectableLedgers.some((l) => l.id === selectedLedgerId)) {
      const fallback = selectableLedgers[0]?.id ?? '';
      setSelectedLedgerId(fallback);
    }
  }, [selectableLedgers, selectedLedgerId]);

  const selectedLedger = useMemo(
    () => ledgers.find((l) => l.id === selectedLedgerId) ?? null,
    [ledgers, selectedLedgerId]
  );

  const ledgersById = useMemo(() => new Map(ledgers.map((l) => [l.id, l])), [ledgers]);
  const vTypesById = useMemo(() => new Map(voucherTypes.map((vt) => [vt.id, vt])), [voucherTypes]);

  const statement = useMemo(() => {
    if (!selectedLedger) return null;
    const entriesByVoucher = new Map<string, typeof entries>();
    for (const e of entries) {
      const list = entriesByVoucher.get(e.voucherId) ?? [];
      list.push(e);
      entriesByVoucher.set(e.voucherId, list);
    }
    const mapped = vouchers.map((voucher) => {
      const vt = vTypesById.get(voucher.voucherTypeId);
      return {
        voucher,
        entries: entriesByVoucher.get(voucher.id) ?? [],
        voucherTypeName: vt?.name ?? '',
        voucherTypeCode: vt?.code ?? '',
      };
    });
    return runningBalance(selectedLedger, mapped, ledgersById, groups, {
      fromDateIso: fromDateIso || undefined,
      toDateIso: toDateIso || undefined,
    });
  }, [entries, fromDateIso, groups, ledgersById, selectedLedger, toDateIso, vTypesById, vouchers]);

  const openBills = useMemo(() => {
    if (!selectedLedger || !activeCompany) return [];
    return listOpenBillsForLedger({
      ledger: selectedLedger,
      vouchers,
      entries,
      billRefs,
      asOfDateIso: toDateIso || todayIso(),
      booksBeginIso: activeCompany.booksBeginIso,
      groups,
    });
  }, [activeCompany, billRefs, entries, groups, selectedLedger, toDateIso, vouchers]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('partyStatement.title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const handleSelectLedger = (nextId: string) => {
    setSelectedLedgerId(nextId);
    const next = new URLSearchParams(searchParams);
    next.set('ledgerId', nextId);
    setSearchParams(next, { replace: true });
  };

  const buildShareText = (): string => {
    if (!selectedLedger || !statement || !activeCompany) return '';
    const lines: string[] = [
      `${activeCompany.name} — ${t('partyStatement.title')}`,
      `${t('outstanding.colParty')}: ${selectedLedger.name}`,
      `${t('financialReports.periodLabel')}: ${formatDisplayDate(fromDateIso)} - ${formatDisplayDate(toDateIso)}`,
      `${t('ledgerVouchers.openingBalance')}: ${formatINR(statement.opening.amountPaise, { side: statement.opening.side })}`,
      `${t('ledgerVouchers.closingBalance')}: ${formatINR(statement.closing.amountPaise, { side: statement.closing.side })}`,
    ];
    if (openBills.length > 0) {
      lines.push(`${t('partyStatement.pendingBills')}:`);
      openBills.forEach((b) => {
        lines.push(
          `• ${b.refName} (${formatDisplayDate(b.dueDateIso)}): ${formatINR(b.pendingPaise, { side: b.pendingSide })}`
        );
      });
    }
    return lines.join('\n');
  };

  const handleShare = async () => {
    setShareNotice(null);
    const text = buildShareText();
    if (!text) return;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${selectedLedger?.name ?? 'Party'} — ${t('partyStatement.title')}`,
          text,
        });
        setShareNotice(t('partyStatement.sharedSuccess'));
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    if (typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        setShareNotice(t('partyStatement.copiedFallback'));
        return;
      } catch {
        // Ignore clipboard errors in restricted contexts
      }
    }
    setShareNotice(t('partyStatement.shareUnavailable'));
  };

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('partyStatement.title')}</h1>
          <p className="page-subtitle">{t('partyStatement.subtitle')}</p>
        </div>
      </div>

      <ReportToolbar
        companyName={activeCompany?.name ?? ''}
        reportTitle={t('partyStatement.title')}
        activeFy={activeFy}
        fromDateIso={fromDateIso}
        toDateIso={toDateIso}
        onChangeRange={setDateRange}
      />

      <div className="filter-bar no-print" style={{ marginBottom: 14 }}>
        <label className="form-field" style={{ flex: '2 1 260px' }}>
          <span>{t('partyStatement.selectParty')}</span>
          <select
            value={selectedLedgerId}
            onChange={(e) => {
              handleSelectLedger(e.target.value);
            }}
            data-testid="party-statement-select"
          >
            {selectableLedgers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>

        <label className="checkbox-row" style={{ alignSelf: 'flex-end', paddingBottom: 8 }}>
          <input
            type="checkbox"
            checked={partyOnly}
            onChange={(e) => {
              setPartyOnly(e.target.checked);
            }}
          />
          <span>{t('partyStatement.partiesOnlyToggle')}</span>
        </label>

        <div className="toolbar-actions" style={{ alignSelf: 'flex-end' }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void handleShare()}
            data-testid="party-statement-share-btn"
          >
            <Share2 size={16} aria-hidden="true" />
            <span>{t('partyStatement.shareBtn')}</span>
          </button>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={() => {
              window.print();
            }}
            data-testid="party-statement-print-btn"
          >
            <Printer size={16} aria-hidden="true" />
            <span>{t('financialReports.printPdf')}</span>
          </button>
        </div>
      </div>

      {shareNotice && (
        <div
          className="placeholder-banner no-print"
          role="status"
          style={{ marginBottom: 12 }}
          data-testid="party-statement-share-notice"
        >
          {shareNotice}
        </div>
      )}

      {loading ? (
        <p className="page-subtitle">{t('financialReports.loading')}</p>
      ) : !selectedLedger || !statement ? (
        <p className="empty-state">{t('partyStatement.noPartySelected')}</p>
      ) : (
        <>
          <div className="invoice-party-box" style={{ marginBottom: 14 }}>
            <strong>{selectedLedger.name}</strong>
            {selectedLedger.party?.address && (
              <div className="invoice-meta-line">{selectedLedger.party.address}</div>
            )}
            <div className="invoice-meta-line">
              {selectedLedger.party?.state ?? ''}
              {selectedLedger.party?.gstin ? ` | GSTIN: ${selectedLedger.party.gstin}` : ''}
              {selectedLedger.party?.phone ? ` | Tel: ${selectedLedger.party.phone}` : ''}
              {selectedLedger.party?.creditPeriodDays
                ? ` | ${t('partyStatement.creditDays', { days: selectedLedger.party.creditPeriodDays })}`
                : ''}
            </div>
          </div>

          <div className="opening-summary-banner is-balanced" style={{ marginBottom: 14 }}>
            <div className="opening-summary-row">
              <span>
                {t('ledgerVouchers.openingBalance')}:{' '}
                <strong>
                  {formatINR(statement.opening.amountPaise, { side: statement.opening.side })}
                </strong>
              </span>
              <span>
                {t('ledgerVouchers.totalDr')}: <strong>{formatINR(statement.periodDrPaise)}</strong>
              </span>
              <span>
                {t('ledgerVouchers.totalCr')}: <strong>{formatINR(statement.periodCrPaise)}</strong>
              </span>
              <span>
                {t('ledgerVouchers.closingBalance')}:{' '}
                <strong data-testid="party-statement-closing">
                  {formatINR(statement.closing.amountPaise, { side: statement.closing.side })}
                </strong>
              </span>
            </div>
          </div>

          <div className="table-scroll" style={{ marginBottom: 16 }}>
            <table className="data-table" data-testid="party-statement-table">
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
                {statement.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="empty-state">
                      {t('ledgerVouchers.empty')}
                    </td>
                  </tr>
                ) : (
                  statement.rows.map((row) => (
                    <tr
                      key={row.voucher.id}
                      className="clickable-row"
                      onClick={() => void navigate(`/vouchers/edit/${row.voucher.id}`)}
                    >
                      <td>{formatDisplayDate(row.voucher.dateIso)}</td>
                      <td>
                        <strong>{row.particulars}</strong>
                        {row.voucher.narration && (
                          <div className="ledger-alias">{row.voucher.narration}</div>
                        )}
                      </td>
                      <td>{row.voucherTypeName}</td>
                      <td>{row.voucher.voucherNumber}</td>
                      <td className="num-col">{row.drPaise > 0 ? formatINR(row.drPaise) : '—'}</td>
                      <td className="num-col">{row.crPaise > 0 ? formatINR(row.crPaise) : '—'}</td>
                      <td className="num-col">
                        <strong>
                          {formatINR(row.runningBalance.amountPaise, {
                            side: row.runningBalance.side,
                          })}
                        </strong>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {openBills.length > 0 && (
            <section>
              <h2 className="section-title" style={{ marginBottom: 8 }}>
                {t('partyStatement.pendingBills')}
              </h2>
              <div className="table-scroll">
                <table className="data-table" data-testid="party-statement-bills-table">
                  <thead>
                    <tr>
                      <th>{t('outstanding.colBillDate')}</th>
                      <th>{t('outstanding.colRef')}</th>
                      <th>{t('outstanding.colDueDate')}</th>
                      <th className="num-col">{t('outstanding.colPending')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {openBills.map((bill, idx) => (
                      <tr key={`${bill.refName}_${String(idx)}`}>
                        <td>{formatDisplayDate(bill.billDateIso)}</td>
                        <td>
                          {bill.refName} ({bill.type})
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
                          <strong>
                            {formatINR(bill.pendingPaise, { side: bill.pendingSide })}
                          </strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
