import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { formatComboLabel, useShortcuts, type ShortcutCategory } from '../shortcuts';

const CATEGORY_ORDER: readonly ShortcutCategory[] = [
  'vouchers',
  'navigation',
  'actions',
  'general',
];

export function ShortcutsHelpModal() {
  const { t } = useTranslation();
  const { shortcuts, isHelpOpen, setHelpOpen } = useShortcuts();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isHelpOpen) {
      setQuery('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isHelpOpen]);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return shortcuts;
    return shortcuts.filter((item) => {
      const label = t(item.labelKey).toLowerCase();
      const keys = item.bindings.join(' ').toLowerCase();
      const alts = (item.alternateBindings ?? []).join(' ').toLowerCase();
      return label.includes(trimmed) || keys.includes(trimmed) || alts.includes(trimmed);
    });
  }, [query, shortcuts, t]);

  if (!isHelpOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setHelpOpen(false);
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        data-testid="shortcuts-help-modal"
      >
        <div className="modal-header">
          <div>
            <h2 id="shortcuts-modal-title" className="modal-title">
              {t('shortcuts.title')}
            </h2>
            <p className="modal-subtitle">{t('shortcuts.subtitle')}</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setHelpOpen(false);
            }}
            aria-label={t('shortcuts.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <input
          ref={inputRef}
          type="search"
          className="search-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          placeholder={t('shortcuts.searchPlaceholder')}
          aria-label={t('shortcuts.searchPlaceholder')}
        />

        {filtered.length === 0 ? (
          <p className="modal-subtitle">{t('shortcuts.noResults')}</p>
        ) : (
          CATEGORY_ORDER.map((category) => {
            const items = filtered.filter((s) => s.category === category);
            if (items.length === 0) return null;
            return (
              <section key={category}>
                <h3 className="shortcut-category-title">{t(`shortcuts.categories.${category}`)}</h3>
                <div className="shortcut-list">
                  {items.map((item) => (
                    <div key={item.id} className="shortcut-row">
                      <span>{t(item.labelKey)}</span>
                      <div className="shortcut-keys">
                        {item.bindings.map((combo) => (
                          <kbd key={combo} className="kbd-badge">
                            {formatComboLabel(combo)}
                          </kbd>
                        ))}
                        {item.alternateBindings && item.alternateBindings.length > 0 && (
                          <span className="shortcut-alt">
                            {t('shortcuts.alternateLabel')}{' '}
                            {item.alternateBindings.map(formatComboLabel).join(', ')}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
