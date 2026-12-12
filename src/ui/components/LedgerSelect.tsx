import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import type { LedgerBalanceBreakdown } from '../../accounting/balances';
import type { GroupRecord, LedgerRecord } from '../../accounting/types';
import { formatINR } from '../../core/money';
import { LedgerFormModal } from '../../features/masters/LedgerFormModal';

interface LedgerSelectProps {
  dbName: string;
  ledgers: readonly LedgerRecord[];
  groups: readonly GroupRecord[];
  value: string;
  onChange: (ledgerId: string) => void;
  onLedgerCreated: (ledger: LedgerRecord) => void;
  balancesByLedgerId?: ReadonlyMap<string, LedgerBalanceBreakdown>;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  testIdPrefix?: string;
  onSelectedNext?: () => void;
}

/**
 * Reusable type-ahead Ledger dropdown with ArrowUp/Down + Enter selection,
 * live balance display, and inline `Alt+C` Quick Create support.
 */
export function LedgerSelect({
  dbName,
  ledgers,
  groups,
  value,
  onChange,
  onLedgerCreated,
  balancesByLedgerId,
  label,
  compact = false,
  disabled = false,
  testIdPrefix = 'ledger-select',
  onSelectedNext,
}: LedgerSelectProps) {
  const { t } = useTranslation();
  const reactId = useId();
  const listboxId = `${testIdPrefix}-listbox-${reactId}`;
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);

  const groupNameById = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const selectedLedger = useMemo(
    () => ledgers.find((l) => l.id === value) ?? null,
    [ledgers, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const active = ledgers.filter((l) => !l.isDeleted);
    if (!q) return active.slice(0, 40);
    return active
      .filter(
        (l) => l.name.toLowerCase().includes(q) || (l.alias && l.alias.toLowerCase().includes(q))
      )
      .slice(0, 40);
  }, [ledgers, query]);

  const openQuickCreate = () => {
    setIsOpen(false);
    setQuickCreateOpen(true);
  };

  const pickLedger = (item: LedgerRecord) => {
    onChange(item.id);
    setQuery(item.name);
    setIsOpen(false);
    onSelectedNext?.();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;

    if (e.altKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      e.stopPropagation();
      openQuickCreate();
      return;
    }

    if (isOpen && filtered.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightIndex((prev) => (prev + 1) % filtered.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
        return;
      }
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const chosen = filtered[highlightIndex] ?? filtered[0];
        if (chosen) {
          pickLedger(chosen);
        }
        return;
      }
    }

    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
    }
  };

  return (
    <div className="ledger-select-wrapper" onKeyDown={handleKeyDown} data-testid={testIdPrefix}>
      <div className="ledger-select-header">
        <label className="form-field" style={{ flex: 1 }}>
          {!compact && <span>{label ?? t('ledgers.quickSelectLabel')}</span>}
          <input
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-controls={isOpen ? listboxId : undefined}
            aria-activedescendant={
              isOpen && filtered[highlightIndex]
                ? `${listboxId}-opt-${String(highlightIndex)}`
                : undefined
            }
            disabled={disabled}
            value={isOpen ? query : (selectedLedger?.name ?? query)}
            onFocus={() => {
              if (disabled) return;
              setQuery('');
              setHighlightIndex(0);
              setIsOpen(true);
            }}
            onBlur={() => {
              // Brief delay so mouse click on dropdown option runs before close
              window.setTimeout(() => {
                setIsOpen(false);
              }, 160);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlightIndex(0);
              setIsOpen(true);
            }}
            placeholder={t('ledgers.quickSelectPlaceholder')}
            aria-label={label ?? t('ledgers.quickSelectLabel')}
            aria-expanded={isOpen}
            data-testid={`${testIdPrefix}-input`}
          />
        </label>
        <button
          type="button"
          className="icon-btn"
          disabled={disabled}
          onClick={openQuickCreate}
          aria-label={t('ledgers.quickCreateCta')}
          data-testid={`${testIdPrefix}-quick-create`}
        >
          <Plus size={16} aria-hidden="true" />
          {!compact && <span>{t('ledgers.quickCreateCta')}</span>}
        </button>
      </div>

      {isOpen && (
        <div id={listboxId} className="ledger-select-dropdown" role="listbox">
          {filtered.length === 0 ? (
            <button
              type="button"
              className="ledger-select-option"
              onMouseDown={(e) => {
                e.preventDefault();
                openQuickCreate();
              }}
            >
              {t('ledgers.quickCreateCta')}
            </button>
          ) : (
            filtered.map((item, idx) => {
              const bal = balancesByLedgerId?.get(item.id);
              const balText = bal
                ? formatINR(bal.closing.amountPaise, { side: bal.closing.side })
                : '';
              const highlighted = idx === highlightIndex;
              return (
                <button
                  key={item.id}
                  id={`${listboxId}-opt-${String(idx)}`}
                  type="button"
                  role="option"
                  aria-selected={item.id === value}
                  className={`ledger-select-option${
                    item.id === value || highlighted ? ' is-selected' : ''
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickLedger(item);
                  }}
                >
                  <span>
                    {item.name}{' '}
                    <small className="ledger-option-group">
                      ({groupNameById.get(item.groupId) ?? ''})
                    </small>
                  </span>
                  {balText && <span className="ledger-option-group">{balText}</span>}
                </button>
              );
            })
          )}
        </div>
      )}

      {quickCreateOpen && (
        <LedgerFormModal
          open={quickCreateOpen}
          dbName={dbName}
          groups={groups}
          defaultName={query.trim()}
          onClose={() => {
            setQuickCreateOpen(false);
          }}
          onSaved={(created) => {
            setQuickCreateOpen(false);
            onLedgerCreated(created);
            onChange(created.id);
            setQuery(created.name);
          }}
        />
      )}
    </div>
  );
}
