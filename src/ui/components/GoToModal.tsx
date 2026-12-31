import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { CTRLBOOKS_NAV_ITEMS } from '../navigation/routes';
import { useShortcuts } from '../shortcuts';

export function GoToModal() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isGoToOpen, setGoToOpen } = useShortcuts();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const destinations = useMemo(
    () => [
      ...CTRLBOOKS_NAV_ITEMS.map((item) => ({
        path: item.path,
        label: t(item.labelKey),
        badge: item.path,
      })),
      {
        path: '/companies',
        label: t('nav.companies'),
        badge: '/companies',
      },
      {
        path: '/upgrade',
        label: t('license.pageTitle'),
        badge: '/upgrade',
      },
      {
        path: '/help',
        label: t('nav.help'),
        badge: '/help',
      },
    ],
    [t]
  );

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return destinations;
    return destinations.filter(
      (d) => d.label.toLowerCase().includes(trimmed) || d.badge.toLowerCase().includes(trimmed)
    );
  }, [destinations, query]);

  useEffect(() => {
    if (isGoToOpen) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [isGoToOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isGoToOpen) return null;

  const jumpTo = (path: string) => {
    setGoToOpen(false);
    void navigate(path);
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (filtered.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[selectedIndex];
      if (target) jumpTo(target.path);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setGoToOpen(false);
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="goto-title"
        data-testid="goto-modal"
      >
        <div className="modal-header">
          <h2 id="goto-title" className="modal-title">
            {t('shortcuts.goToTitle')}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setGoToOpen(false);
            }}
            aria-label={t('common.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <input
          type="text"
          className="text-input"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder={t('shortcuts.goToPlaceholder')}
          aria-label={t('shortcuts.goToPlaceholder')}
        />

        <ul className="goto-list" role="listbox" style={{ marginTop: '0.75rem' }}>
          {filtered.length === 0 ? (
            <li className="page-subtitle" style={{ padding: '0.75rem' }}>
              {t('shortcuts.noMatches')}
            </li>
          ) : (
            filtered.map((dest, idx) => (
              <li key={dest.path}>
                <button
                  type="button"
                  role="option"
                  aria-selected={idx === selectedIndex}
                  className={`goto-item${idx === selectedIndex ? ' is-selected' : ''}`}
                  onClick={() => {
                    jumpTo(dest.path);
                  }}
                >
                  <span>{dest.label}</span>
                  <kbd className="kbd">{dest.badge}</kbd>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
