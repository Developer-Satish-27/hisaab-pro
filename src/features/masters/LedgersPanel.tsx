import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Award, Download, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import type { GroupRecord, LedgerRecord } from '../../accounting/types';
import { formatINR, fromPaise } from '../../core/money';
import { softDeleteLedger } from '../../data/repositories';
import { FREE_LEDGER_LIMIT, getLedgerQuotaStatus } from '../../license/limits';
import { useEntitlement } from '../../license/useEntitlement';
import { LedgerSelect } from '../../ui/components/LedgerSelect';
import { VirtualizedList } from '../../ui/components/VirtualizedList';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useShortcuts } from '../../ui/shortcuts';
import { LedgerFormModal } from './LedgerFormModal';

type SortOption = 'name_asc' | 'name_desc' | 'group' | 'balance_desc';

interface LedgersPanelProps {
  dbName: string;
  groups: readonly GroupRecord[];
  ledgers: readonly LedgerRecord[];
  onChanged: () => Promise<void>;
}

/**
 * Escapes CSV cell values against spreadsheet formula injection (=, +, -, @).
 */
function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function LedgersPanel({ dbName, groups, ledgers, onChanged }: LedgersPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isPremium } = useEntitlement();
  const formatError = useDomainErrorMessage();

  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortOption>('name_asc');
  const [quickLedgerId, setQuickLedgerId] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingLedger, setEditingLedger] = useState<LedgerRecord | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { registerHandlers } = useShortcuts();

  const quota = useMemo(() => getLedgerQuotaStatus(ledgers, 1, isPremium), [isPremium, ledgers]);

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => a.name.localeCompare(b.name)),
    [groups]
  );

  const filteredLedgers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ledgers.filter((l) => {
      if (groupFilter !== 'all' && l.groupId !== groupFilter) return false;
      if (!q) return true;
      return l.name.toLowerCase().includes(q) || (l.alias && l.alias.toLowerCase().includes(q));
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'name_desc') return b.name.localeCompare(a.name);
      if (sortBy === 'group') {
        const ga = groupMap.get(a.groupId)?.name ?? '';
        const gb = groupMap.get(b.groupId)?.name ?? '';
        return ga.localeCompare(gb) || a.name.localeCompare(b.name);
      }
      if (sortBy === 'balance_desc') {
        return b.openingBalancePaise - a.openingBalancePaise || a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [groupFilter, groupMap, ledgers, search, sortBy]);

  const handleOpenCreate = useCallback(() => {
    if (!quota.allowed) {
      setUpgradeModalOpen(true);
      return;
    }
    setEditingLedger(null);
    setFormOpen(true);
  }, [quota.allowed]);

  useEffect(() => {
    return registerHandlers({
      'action.create': handleOpenCreate,
    });
  }, [handleOpenCreate, registerHandlers]);

  const handleOpenEdit = (ledger: LedgerRecord) => {
    setEditingLedger(ledger);
    setFormOpen(true);
  };

  const handleDelete = async (ledger: LedgerRecord) => {
    setActionError(null);
    try {
      await softDeleteLedger(dbName, ledger.id);
      await onChanged();
    } catch (err) {
      setActionError(formatError(err));
    }
  };

  const handleExportCsv = () => {
    const headers = ['Name', 'Alias', 'Group', 'Opening Balance', 'Side', 'Bill-wise', 'System'];
    const rows = filteredLedgers.map((l) => [
      escapeCsvCell(l.name),
      escapeCsvCell(l.alias ?? ''),
      escapeCsvCell(groupMap.get(l.groupId)?.name ?? ''),
      escapeCsvCell(fromPaise(l.openingBalancePaise)),
      escapeCsvCell(l.openingBalanceSide),
      escapeCsvCell(l.isBillWise ? 'Yes' : 'No'),
      escapeCsvCell(l.isSystem ? 'Yes' : 'No'),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'hisaabpro-ledgers.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="panel-stack">
      <div className="toolbar-row">
        <div className="toolbar-info" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className={`status-chip ${quota.allowed ? 'is-accent' : 'is-gold'}`}
            data-testid="ledger-quota-badge"
          >
            {isPremium
              ? t('ledgers.quotaUnlimited', { used: quota.used })
              : t('ledgers.quotaMeter', { used: quota.used, limit: FREE_LEDGER_LIMIT })}
          </span>
          {!isPremium && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => void navigate('/upgrade')}
              data-testid="ledgers-upgrade-btn"
            >
              <Award size={14} aria-hidden="true" />
              <span>{t('license.openUpgradeBtn')}</span>
            </button>
          )}
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={handleExportCsv}
            data-testid="export-ledgers-btn"
          >
            <Download size={16} aria-hidden="true" />
            <span>{t('ledgers.exportBtn')}</span>
          </button>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={handleOpenCreate}
            data-testid="create-ledger-btn"
          >
            <Plus size={16} aria-hidden="true" />
            <span>{t('ledgers.createBtn')}</span>
          </button>
        </div>
      </div>

      {!quota.allowed && (
        <div className="warning-banner" role="status" data-testid="quota-limit-banner">
          <strong>{t('ledgers.quotaUpgradeTitle')}</strong>
          <p style={{ margin: '4px 0 0' }}>{t('ledgers.quotaUpgradeBody')}</p>
        </div>
      )}

      {actionError && (
        <div className="error-banner" role="alert">
          {actionError}
        </div>
      )}

      <LedgerSelect
        dbName={dbName}
        ledgers={ledgers}
        groups={groups}
        value={quickLedgerId}
        onChange={setQuickLedgerId}
        onLedgerCreated={() => {
          void onChanged();
        }}
      />

      <div className="filter-bar">
        <input
          type="search"
          className="search-input"
          style={{ marginBottom: 0, flex: '2 1 220px' }}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          placeholder={t('ledgers.searchPlaceholder')}
          aria-label={t('ledgers.searchPlaceholder')}
          data-testid="ledger-search-input"
        />

        <select
          value={groupFilter}
          onChange={(e) => {
            setGroupFilter(e.target.value);
          }}
          aria-label={t('ledgers.filterAllGroups')}
          className="filter-select"
        >
          <option value="all">{t('ledgers.filterAllGroups')}</option>
          {sortedGroups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value as SortOption);
          }}
          aria-label={t('ledgers.sortLabel')}
          className="filter-select"
        >
          <option value="name_asc">{t('ledgers.sortNameAsc')}</option>
          <option value="name_desc">{t('ledgers.sortNameDesc')}</option>
          <option value="group">{t('ledgers.sortGroup')}</option>
          <option value="balance_desc">{t('ledgers.sortBalanceDesc')}</option>
        </select>
      </div>

      {filteredLedgers.length === 0 ? (
        <div className="placeholder-banner">{t('ledgers.empty')}</div>
      ) : (
        <VirtualizedList
          items={filteredLedgers}
          itemHeight={76}
          maxHeight={420}
          getKey={(item) => item.id}
          ariaLabel={t('routes.masters.tabs.ledgers')}
          renderRow={(ledger) => {
            const grpName = groupMap.get(ledger.groupId)?.name ?? '';
            return (
              <div className="ledger-row" data-testid={`ledger-row-${ledger.name}`}>
                <div className="ledger-row-main">
                  <div className="ledger-row-title">
                    <strong>{ledger.name}</strong>
                    {ledger.alias && <span className="ledger-alias">({ledger.alias})</span>}
                    {ledger.isSystem && (
                      <span className="status-chip is-muted">{t('ledgers.systemBadge')}</span>
                    )}
                    {ledger.isBillWise && (
                      <span className="status-chip">{t('ledgers.billWiseBadge')}</span>
                    )}
                  </div>
                  <div className="ledger-row-sub">{grpName}</div>
                </div>

                <div className="ledger-row-right">
                  <span className="ledger-balance">
                    {formatINR(ledger.openingBalancePaise, { side: ledger.openingBalanceSide })}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      handleOpenEdit(ledger);
                    }}
                    aria-label={`${t('ledgers.editBtn')} ${ledger.name}`}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  {ledger.isSystem ? (
                    <span className="reserved-lock" title={t('ledgers.systemBadge')}>
                      <Lock size={15} aria-hidden="true" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn is-danger"
                      onClick={() => void handleDelete(ledger)}
                      aria-label={`${t('ledgers.deleteBtn')} ${ledger.name}`}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          }}
        />
      )}

      {formOpen && (
        <LedgerFormModal
          open={formOpen}
          dbName={dbName}
          groups={groups}
          editingLedger={editingLedger}
          onClose={() => {
            setFormOpen(false);
          }}
          onSaved={() => {
            setFormOpen(false);
            void onChanged();
          }}
        />
      )}

      {upgradeModalOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setUpgradeModalOpen(false);
          }}
        >
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="upgrade-limit-title"
            data-testid="upgrade-limit-modal"
          >
            <h2 id="upgrade-limit-title" className="modal-title">
              {t('ledgers.quotaUpgradeTitle')}
            </h2>
            <p className="modal-subtitle">{t('ledgers.quotaUpgradeBody')}</p>
            <div className="modal-actions" style={{ marginTop: 16 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setUpgradeModalOpen(false);
                }}
              >
                {t('shortcuts.close')}
              </button>
              <button
                type="button"
                className="icon-btn is-primary"
                onClick={() => {
                  setUpgradeModalOpen(false);
                  void navigate('/upgrade');
                }}
                data-testid="upgrade-modal-go-btn"
              >
                {t('license.openUpgradeBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
