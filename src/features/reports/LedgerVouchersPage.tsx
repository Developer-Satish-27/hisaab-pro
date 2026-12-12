import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { runningBalance } from '../../accounting/balances';
import { DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import type { FinancialYearRecord, GroupRecord, LedgerRecord } from '../../accounting/types';
import { scopeDatasetToFinancialYear } from '../../accounting/yearEnd';
import { formatDisplayDate, isDateInRange } from '../../core/dates';
import { formatINR } from '../../core/money';
import {
  listFinancialYears,
  listGroups,
  listLedgers,
  listVouchersWithEntries,
  type VoucherWithDetails,
} from '../../data/repositories';
import { LedgerSelect } from '../../ui/components/LedgerSelect';
import { useCompany } from '../company/useCompany';

export function LedgerVouchersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { activeCompany, loading: companyLoading, openWizard } = useCompany();

  const [fys, setFys] = useState<FinancialYearRecord[]>([]);
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [ledgers, setLedgers] = useState<LedgerRecord[]>([]);
  const [bundles, setBundles] = useState<VoucherWithDetails[]>([]);
  const [selectedLedgerId, setSelectedLedgerId] = useState<string>(
    () => searchParams.get('ledgerId') ?? DEFAULT_LEDGER_IDS.CASH
  );
  const [fromDate, setFromDate] = useState(() => searchParams.get('from') ?? '');
  const [toDate, setToDate] = useState(() => searchParams.get('to') ?? '');

  const loadStatementData = useCallback(async () => {
    if (!activeCompany) return;
    const [fyList, gList, lList, bList] = await Promise.all([
      listFinancialYears(activeCompany.dbName),
      listGroups(activeCompany.dbName),
      listLedgers(activeCompany.dbName),
      listVouchersWithEntries(activeCompany.dbName),
    ]);
    const activeFy = fyList.find((f) => f.isActive) ?? fyList[0];
    setFys(fyList);
    setFromDate((prev) => prev || activeFy?.startIso || activeCompany.fyStartIso);
    setToDate((prev) => prev || activeFy?.endIso || '');
    setGroups(gList);
    setLedgers(lList);
    setBundles(bList);

    setSelectedLedgerId((prev) => {
      if (lList.some((l) => l.id === prev)) return prev;
      return lList[0]?.id ?? '';
    });
  }, [activeCompany]);

  useEffect(() => {
    void loadStatementData();
  }, [loadStatementData]);

  const viewedFy = useMemo(() => {
    const activeFy = fys.find((f) => f.isActive) ?? fys[0] ?? null;
    if (fromDate) {
      const matched = fys.find((f) => isDateInRange(fromDate, f.startIso, f.endIso));
      if (matched) return matched;
    }
    return activeFy;
  }, [fromDate, fys]);

  const scoped = useMemo(() => {
    const res = scopeDatasetToFinancialYear({
      targetFy: viewedFy,
      ledgers,
      vouchers: bundles.map((b) => b.voucher),
    });
    const voucherIdSet = new Set(res.vouchers.map((v) => v.id));
    return {
      ledgers: res.ledgers,
      bundles: bundles.filter((b) => voucherIdSet.has(b.voucher.id)),
    };
  }, [bundles, ledgers, viewedFy]);

  const selectedLedger = useMemo(
    () => scoped.ledgers.find((l) => l.id === selectedLedgerId) ?? null,
    [scoped.ledgers, selectedLedgerId]
  );

  const ledgersById = useMemo(
    () => new Map(scoped.ledgers.map((l) => [l.id, l])),
    [scoped.ledgers]
  );

  const statement = useMemo(() => {
    if (!selectedLedger) return null;
    const mapped = scoped.bundles.map((b) => ({
      voucher: b.voucher,
      entries: b.entries,
      voucherTypeName: b.voucherType.name,
      voucherTypeCode: b.voucherType.code,
    }));
    return runningBalance(selectedLedger, mapped, ledgersById, groups, {
      fromDateIso: fromDate || undefined,
      toDateIso: toDate || undefined,
    });
  }, [fromDate, groups, ledgersById, scoped.bundles, selectedLedger, toDate]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('ledgerVouchers.title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('ledgerVouchers.title')}</h1>
          <p className="page-subtitle">{t('ledgerVouchers.subtitle')}</p>
        </div>
      </div>

      {activeCompany && (
        <div className="filter-bar" style={{ marginBottom: 14 }}>
          <div style={{ flex: '2 1 260px' }}>
            <LedgerSelect
              dbName={activeCompany.dbName}
              ledgers={ledgers}
              groups={groups}
              value={selectedLedgerId}
              onChange={setSelectedLedgerId}
              onLedgerCreated={(created) => {
                setSelectedLedgerId(created.id);
                void loadStatementData();
              }}
              label={t('ledgerVouchers.selectLedger')}
              testIdPrefix="ledger-report-select"
            />
          </div>
          <label className="form-field">
            <span>{t('ledgerVouchers.fromDate')}</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
              }}
            />
          </label>
          <label className="form-field">
            <span>{t('ledgerVouchers.toDate')}</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
              }}
            />
          </label>
        </div>
      )}

      {statement && (
        <>
          <div className="opening-summary-banner is-balanced" style={{ marginBottom: 14 }}>
            <div className="opening-summary-row">
              <span>
                {t('ledgerVouchers.openingBalance')}:{' '}
                <strong data-testid="ledger-report-opening">
                  {formatINR(statement.opening.amountPaise, { side: statement.opening.side })}
                </strong>
              </span>
              <span>
                {t('ledgerVouchers.periodTotals')}:{' '}
                <strong>
                  {formatINR(statement.periodDrPaise)} Dr / {formatINR(statement.periodCrPaise)} Cr
                </strong>
              </span>
              <span>
                {t('ledgerVouchers.closingBalance')}:{' '}
                <strong data-testid="ledger-report-closing">
                  {formatINR(statement.closing.amountPaise, { side: statement.closing.side })}
                </strong>
              </span>
            </div>
          </div>

          {statement.rows.length === 0 ? (
            <div className="placeholder-banner">{t('ledgerVouchers.empty')}</div>
          ) : (
            <div className="report-table-wrap">
              <table className="report-table" data-testid="ledger-vouchers-table">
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
                  {statement.rows.map((row) => (
                    <tr
                      key={row.voucher.id}
                      className="report-clickable-row"
                      onClick={() => void navigate(`/vouchers/edit/${row.voucher.id}`)}
                    >
                      <td>{formatDisplayDate(row.voucher.dateIso)}</td>
                      <td>{row.particulars}</td>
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
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
