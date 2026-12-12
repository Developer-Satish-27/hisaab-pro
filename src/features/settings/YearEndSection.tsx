import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarCheck2, CheckCircle2, Lock } from 'lucide-react';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import type { FinancialYearRecord, LedgerRecord } from '../../accounting/types';
import type { YearEndComputationPreview } from '../../accounting/yearEnd';
import { formatDisplayDate } from '../../core/dates';
import { formatINR } from '../../core/money';
import {
  closeFinancialYear,
  listFinancialYears,
  listGroups,
  listLedgers,
  previewYearEndClose,
  switchActiveFinancialYear,
} from '../../data/repositories';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useCompany } from '../company/useCompany';

export function YearEndSection() {
  const { t } = useTranslation();
  const formatError = useDomainErrorMessage();
  const { activeCompany, refreshCompanies } = useCompany();

  const [fys, setFys] = useState<FinancialYearRecord[]>([]);
  const [capitalLedgers, setCapitalLedgers] = useState<LedgerRecord[]>([]);
  const [transferToLedgerId, setTransferToLedgerId] = useState<string>(
    DEFAULT_LEDGER_IDS.PROFIT_AND_LOSS
  );
  const [preview, setPreview] = useState<YearEndComputationPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadYears = useCallback(async () => {
    if (!activeCompany) return;
    const [fyList, ledgers, groups] = await Promise.all([
      listFinancialYears(activeCompany.dbName),
      listLedgers(activeCompany.dbName),
      listGroups(activeCompany.dbName),
    ]);
    setFys(fyList);
    const capitalGroupIds = new Set(
      groups
        .filter(
          (g) =>
            !g.isDeleted &&
            (g.id === DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT ||
              g.parentId === DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT)
        )
        .map((g) => g.id)
    );
    const eligible = ledgers.filter((l) => !l.isDeleted && capitalGroupIds.has(l.groupId));
    setCapitalLedgers(eligible);
    if (eligible.some((l) => l.id === DEFAULT_LEDGER_IDS.PROFIT_AND_LOSS)) {
      setTransferToLedgerId(DEFAULT_LEDGER_IDS.PROFIT_AND_LOSS);
    } else if (eligible[0]) {
      setTransferToLedgerId(eligible[0].id);
    }
  }, [activeCompany]);

  useEffect(() => {
    void loadYears();
  }, [loadYears]);

  if (!activeCompany) return null;

  const openFy = fys.find((f) => f.isActive && !f.isClosed) ?? fys.find((f) => !f.isClosed);

  const handlePreview = async () => {
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      const p = await previewYearEndClose(activeCompany.dbName, {
        fyId: openFy?.id,
        transferToLedgerId,
      });
      setPreview(p);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCloseYear = async () => {
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await closeFinancialYear(activeCompany.dbName, {
        fyId: openFy?.id,
        transferToLedgerId,
      });
      setPreview(null);
      await loadYears();
      await refreshCompanies();
      setNotice(
        t('security.yearEnd.closedSuccess', {
          oldFy: res.closedFy.label,
          newFy: res.newFy.label,
        })
      );
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchFy = async (fyId: string) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const switched = await switchActiveFinancialYear(activeCompany.dbName, fyId);
      await loadYears();
      await refreshCompanies();
      setNotice(t('security.yearEnd.switchedFyMsg', { label: switched.label }));
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  return (
    <section
      className="settings-row"
      style={{ flexDirection: 'column', alignItems: 'stretch' }}
      data-testid="year-end-section"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <CalendarCheck2 size={18} aria-hidden="true" />
        <h2>{t('security.yearEnd.sectionTitle')}</h2>
      </div>
      <p className="page-subtitle">{t('security.yearEnd.sectionDesc')}</p>

      {notice && (
        <div
          className="placeholder-banner"
          role="status"
          style={{ marginTop: 8 }}
          data-testid="yearend-notice"
        >
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="error-banner" role="alert" style={{ marginTop: 8 }}>
          {errorMsg}
        </div>
      )}

      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="data-table" data-testid="financial-years-table">
          <thead>
            <tr>
              <th>{t('security.yearEnd.colFy')}</th>
              <th>{t('financialReports.periodLabel')}</th>
              <th>{t('common.status')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {fys.map((fy) => (
              <tr key={fy.id} data-testid={`fy-row-${fy.label}`}>
                <td>
                  <strong>{fy.label}</strong>
                </td>
                <td>
                  {formatDisplayDate(fy.startIso)} — {formatDisplayDate(fy.endIso)}
                </td>
                <td>
                  <span className={`status-chip ${fy.isActive ? 'is-accent' : ''}`}>
                    {fy.isClosed
                      ? t('security.yearEnd.statusClosed')
                      : t('security.yearEnd.statusOpen')}
                    {fy.isActive ? ` (${t('routes.companies.activeBadge')})` : ''}
                  </span>
                </td>
                <td>
                  {!fy.isActive && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void handleSwitchFy(fy.id)}
                      data-testid={`switch-fy-${fy.label}`}
                    >
                      {t('security.yearEnd.viewFyBtn')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {openFy && (
        <div style={{ marginTop: 14 }}>
          <div className="form-grid">
            <label className="form-field">
              <span>{t('security.yearEnd.transferLedgerLabel')}</span>
              <select
                value={transferToLedgerId}
                onChange={(e) => {
                  setTransferToLedgerId(e.target.value);
                  setPreview(null);
                }}
                data-testid="yearend-transfer-select"
              >
                {capitalLedgers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="toolbar-row" style={{ marginTop: 10, gap: 8 }}>
            <button
              type="button"
              className="icon-btn"
              disabled={busy}
              onClick={() => void handlePreview()}
              data-testid="yearend-preview-btn"
            >
              {t('security.yearEnd.previewBtn', { label: openFy.label })}
            </button>
          </div>

          {preview && (
            <div
              className="opening-summary-banner is-balanced"
              style={{ marginTop: 12 }}
              data-testid="yearend-preview-box"
            >
              <div>
                <strong>
                  {t('security.yearEnd.previewHeading', {
                    oldFy: preview.oldFy.label,
                    newFy: preview.nextFyRange.label,
                  })}
                </strong>
                <div className="opening-summary-row" style={{ marginTop: 6 }}>
                  <span>
                    {preview.netProfitPaise >= 0
                      ? t('financialReports.profitLoss.netProfit')
                      : t('financialReports.profitLoss.netLoss')}
                    : <strong>{formatINR(Math.abs(preview.netProfitPaise))}</strong>
                  </span>
                  <span>
                    {t('security.yearEnd.closingStockCarried')}:{' '}
                    <strong>{formatINR(preview.closingStockPaise)}</strong>
                  </span>
                  <span>
                    {t('routes.masters.openingBalance.totalDr')}:{' '}
                    <strong>{formatINR(preview.totalOpeningDrPaise)}</strong>
                  </span>
                  <span>
                    {t('routes.masters.openingBalance.totalCr')}:{' '}
                    <strong>{formatINR(preview.totalOpeningCrPaise)}</strong>
                  </span>
                </div>
                <p style={{ margin: '6px 0' }}>
                  {preview.isBalanced ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircle2 size={15} aria-hidden="true" />
                      {t('security.yearEnd.openingBalancedOk')}
                    </span>
                  ) : (
                    t('security.yearEnd.openingDiffCarried')
                  )}
                </p>
                <button
                  type="button"
                  className="icon-btn is-primary"
                  disabled={busy}
                  onClick={() => void handleCloseYear()}
                  data-testid="yearend-close-btn"
                >
                  <Lock size={15} aria-hidden="true" />
                  <span>{t('security.yearEnd.confirmCloseBtn')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
