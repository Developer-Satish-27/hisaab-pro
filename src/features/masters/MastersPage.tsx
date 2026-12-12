import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { calculateOpeningBalanceDifference } from '../../accounting/ledgers';
import type { GroupRecord, LedgerRecord } from '../../accounting/types';
import { formatINR } from '../../core/money';
import { listGroups, listLedgers } from '../../data/repositories';
import { useCompany } from '../company/useCompany';
import { GroupsPanel } from './GroupsPanel';
import { InventoryMastersPanel } from './InventoryMastersPanel';
import { LedgersPanel } from './LedgersPanel';
import { StarterTemplatesPanel } from './StarterTemplatesPanel';
import { TaxMastersPanel } from './TaxMastersPanel';

type MastersTab = 'ledgers' | 'groups' | 'inventory' | 'tax' | 'templates';

export function MastersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeCompany, loading: companyLoading, openWizard } = useCompany();

  const [tab, setTab] = useState<MastersTab>('ledgers');
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [ledgers, setLedgers] = useState<LedgerRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const loadMasters = useCallback(async () => {
    if (!activeCompany) {
      setGroups([]);
      setLedgers([]);
      return;
    }
    setDataLoading(true);
    try {
      const [gList, lList] = await Promise.all([
        listGroups(activeCompany.dbName),
        listLedgers(activeCompany.dbName),
      ]);
      setGroups(gList);
      setLedgers(lList);
    } finally {
      setDataLoading(false);
    }
  }, [activeCompany]);

  useEffect(() => {
    void loadMasters();
  }, [loadMasters]);

  const openingSummary = useMemo(() => calculateOpeningBalanceDifference(ledgers), [ledgers]);

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('routes.masters.title')}</h1>
        <p className="page-subtitle">{t('routes.masters.needCompany')}</p>
        <div className="toolbar-actions" style={{ marginTop: 16 }}>
          <button type="button" className="icon-btn is-primary" onClick={openWizard}>
            {t('routes.companies.createBtn')}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              void navigate('/companies');
            }}
          >
            {t('routes.masters.goToCompanies')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('routes.masters.title')}</h1>
          <p className="page-subtitle">{t('routes.masters.subtitle')}</p>
        </div>
        {activeCompany && <span className="status-chip is-accent">{activeCompany.name}</span>}
      </div>

      {activeCompany && (
        <>
          <div
            className={`opening-summary-banner ${
              openingSummary.differenceSide ? 'is-warning' : 'is-balanced'
            }`}
            data-testid="opening-balance-summary"
          >
            <div className="opening-summary-row">
              <strong>{t('routes.masters.openingBalance.title')}</strong>
              <span>
                {t('routes.masters.openingBalance.totalDr')}:{' '}
                <strong>{formatINR(openingSummary.totalDrPaise)}</strong> •{' '}
                {t('routes.masters.openingBalance.totalCr')}:{' '}
                <strong>{formatINR(openingSummary.totalCrPaise)}</strong>
              </span>
            </div>
            <div style={{ marginTop: 4 }}>
              {openingSummary.differenceSide ? (
                <span>
                  <strong>{t('routes.masters.openingBalance.differenceLabel')}:</strong>{' '}
                  {t('routes.masters.openingBalance.differenceWarning', {
                    amount: formatINR(openingSummary.differencePaise),
                    side: openingSummary.differenceSide,
                  })}
                </span>
              ) : (
                <span>{t('routes.masters.openingBalance.balanced')}</span>
              )}
            </div>
          </div>

          <div className="segmented-group" role="tablist" style={{ marginTop: 14 }}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'ledgers'}
              className={`segment-btn${tab === 'ledgers' ? ' is-active' : ''}`}
              onClick={() => {
                setTab('ledgers');
              }}
              data-testid="masters-tab-ledgers"
            >
              {t('routes.masters.tabs.ledgers')} ({ledgers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'groups'}
              className={`segment-btn${tab === 'groups' ? ' is-active' : ''}`}
              onClick={() => {
                setTab('groups');
              }}
              data-testid="masters-tab-groups"
            >
              {t('routes.masters.tabs.groups')} ({groups.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'inventory'}
              className={`segment-btn${tab === 'inventory' ? ' is-active' : ''}`}
              onClick={() => {
                setTab('inventory');
              }}
              data-testid="masters-tab-inventory"
            >
              {t('routes.masters.tabs.inventory')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'tax'}
              className={`segment-btn${tab === 'tax' ? ' is-active' : ''}`}
              onClick={() => {
                setTab('tax');
              }}
              data-testid="masters-tab-tax"
            >
              {t('routes.masters.tabs.tax')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'templates'}
              className={`segment-btn${tab === 'templates' ? ' is-active' : ''}`}
              onClick={() => {
                setTab('templates');
              }}
              data-testid="masters-tab-templates"
            >
              {t('routes.masters.tabs.templates')}
            </button>
          </div>

          <div style={{ marginTop: 16 }}>
            {!dataLoading && tab === 'ledgers' && (
              <LedgersPanel
                dbName={activeCompany.dbName}
                groups={groups}
                ledgers={ledgers}
                onChanged={loadMasters}
              />
            )}
            {!dataLoading && tab === 'groups' && (
              <GroupsPanel dbName={activeCompany.dbName} groups={groups} onChanged={loadMasters} />
            )}
            {!dataLoading && tab === 'inventory' && (
              <InventoryMastersPanel
                dbName={activeCompany.dbName}
                enableGodowns={Boolean(activeCompany.features.enableGodowns)}
              />
            )}
            {!dataLoading && tab === 'tax' && (
              <TaxMastersPanel
                dbName={activeCompany.dbName}
                ledgers={ledgers}
                onLedgersChanged={loadMasters}
              />
            )}
            {!dataLoading && tab === 'templates' && (
              <StarterTemplatesPanel
                dbName={activeCompany.dbName}
                groups={groups}
                ledgers={ledgers}
                onApplied={loadMasters}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
