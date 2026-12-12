import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';
import type { LedgerBalanceBreakdown } from '../../accounting/balances';
import type { GroupRecord, LedgerRecord } from '../../accounting/types';
import { formatINR } from '../../core/money';

interface LedgerBottomSheetProps {
  open: boolean;
  ledgers: readonly LedgerRecord[];
  groups: readonly GroupRecord[];
  balancesByLedgerId: ReadonlyMap<string, LedgerBalanceBreakdown>;
  selectedLedgerId: string;
  onSelect: (ledgerId: string) => void;
  onQuickCreate: () => void;
  onClose: () => void;
}

export function LedgerBottomSheet({
  open,
  ledgers,
  groups,
  balancesByLedgerId,
  selectedLedgerId,
  onSelect,
  onQuickCreate,
  onClose,
}: LedgerBottomSheetProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');

  const groupNameMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const active = ledgers.filter((l) => !l.isDeleted);
    if (!q) return active;
    return active.filter(
      (l) => l.name.toLowerCase().includes(q) || (l.alias && l.alias.toLowerCase().includes(q))
    );
  }, [ledgers, query]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop bottom-sheet-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel bottom-sheet-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ledger-sheet-title"
        data-testid="ledger-bottom-sheet"
      >
        <div className="modal-header">
          <h2 id="ledger-sheet-title" className="modal-title">
            {t('vouchers.ledgerLabel')}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={t('shortcuts.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="toolbar-row" style={{ marginBottom: 10 }}>
          <input
            type="search"
            className="search-input"
            style={{ marginBottom: 0, flex: 1 }}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            placeholder={t('ledgers.quickSelectPlaceholder')}
            aria-label={t('ledgers.quickSelectPlaceholder')}
          />
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={() => {
              onClose();
              onQuickCreate();
            }}
          >
            <Plus size={16} aria-hidden="true" />
            <span>{t('ledgers.quickCreateCta')}</span>
          </button>
        </div>

        <div className="shortcut-list" style={{ maxHeight: '50vh', overflowY: 'auto' }}>
          {filtered.map((item) => {
            const bal = balancesByLedgerId.get(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`quick-tile${item.id === selectedLedgerId ? ' is-active-tile' : ''}`}
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
              >
                <span>
                  <strong>{item.name}</strong>
                  <br />
                  <small className="ledger-alias">{groupNameMap.get(item.groupId) ?? ''}</small>
                </span>
                {bal && (
                  <span className="ledger-balance">
                    {formatINR(bal.closing.amountPaise, { side: bal.closing.side })}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
