import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { GATEWAY_NAV_ITEMS, VOUCHER_ROUTES } from '../navigation/routes';
import { useShortcuts } from '../shortcuts';

export function GoToModal() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isGoToOpen, setGoToOpen } = useShortcuts();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const destinations = useMemo(
    () => [
      ...GATEWAY_NAV_ITEMS.map((item) => ({
        path: item.path,
        label: t(item.labelKey),
        badge: item.path,
      })),
      {
        path: '/reports/trial-balance',
        label: t('financialReports.trialBalance.title'),
        badge: '/reports/trial-balance',
      },
      {
        path: '/reports/profit-loss',
        label: t('financialReports.profitLoss.title'),
        badge: '/reports/profit-loss',
      },
      {
        path: '/reports/balance-sheet',
        label: t('financialReports.balanceSheet.title'),
        badge: '/reports/balance-sheet',
      },
      {
        path: '/reports/group-summary',
        label: t('financialReports.groupSummary.title'),
        badge: '/reports/group-summary',
      },
      {
        path: '/reports/cash-book',
        label: t('financialReports.cashBook.title'),
        badge: '/reports/cash-book',
      },
      {
        path: '/reports/bank-book',
        label: t('financialReports.bankBook.title'),
        badge: '/reports/bank-book',
      },
      {
        path: '/reports/receivables',
        label: t('financialReports.receivables.title'),
        badge: '/reports/receivables',
      },
      {
        path: '/reports/payables',
        label: t('financialReports.payables.title'),
        badge: '/reports/payables',
      },
      {
        path: '/reports/party-statement',
        label: t('partyStatement.title'),
        badge: '/reports/party-statement',
      },
      {
        path: '/reports/bank-reconciliation',
        label: t('brs.title'),
        badge: '/reports/bank-reconciliation',
      },
      {
        path: '/utilities/import-export',
        label: t('importExport.title'),
        badge: '/utilities/import-export',
      },
      {
        path: '/utilities/backup',
        label: t('security.backup.pageTitle'),
        badge: '/utilities/backup',
      },
      {
        path: '/upgrade',
        label: t('license.pageTitle'),
        badge: '/upgrade',
      },
      { path: '/reports/day-book', label: t('dayBook.title'), badge: '/reports/day-book' },
      {
        path: '/reports/ledger-vouchers',
        label: t('ledgerVouchers.title'),
        badge: '/reports/ledger-vouchers',
      },
      {
        path: '/reports/stock-summary',
        label: t('inventory.reports.stockSummaryTitle'),
        badge: '/reports/stock-summary',
      },
      {
        path: '/reports/stock-item',
        label: t('inventory.reports.itemLedgerTitle'),
        badge: '/reports/stock-item',
      },
      {
        path: '/reports/godowns',
        label: t('inventory.reports.godownTitle'),
        badge: '/reports/godowns',
      },
      {
        path: '/reports/gst-summary',
        label: t('tax.reports.gstSummaryTitle'),
        badge: '/reports/gst-summary',
      },
      {
        path: '/reports/gstr-1',
        label: t('tax.reports.gstr1Title'),
        badge: '/reports/gstr-1',
      },
      {
        path: '/reports/gstr-3b',
        label: t('tax.reports.gstr3bTitle'),
        badge: '/reports/gstr-3b',
      },
      {
        path: '/reports/tds',
        label: t('tax.reports.tdsTitle'),
        badge: '/reports/tds',
      },
      ...VOUCHER_ROUTES.map((v) => ({
        path: v.path,
        label: t(v.labelKey),
        badge: v.defaultKey,
      })),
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
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="goto-modal-title"
        data-testid="goto-modal"
      >
        <div className="modal-header">
          <div>
            <h2 id="goto-modal-title" className="modal-title">
              {t('goToModal.title')}
            </h2>
            <p className="modal-subtitle">{t('goToModal.hint')}</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setGoToOpen(false);
            }}
            aria-label={t('shortcuts.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <input
          autoFocus
          type="search"
          className="search-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder={t('goToModal.placeholder')}
          aria-label={t('goToModal.placeholder')}
        />

        {filtered.length === 0 ? (
          <p className="modal-subtitle">{t('goToModal.empty')}</p>
        ) : (
          <div className="shortcut-list">
            {filtered.map((item, idx) => (
              <button
                key={item.path}
                type="button"
                className="quick-tile"
                style={idx === selectedIndex ? { borderColor: 'var(--accent-primary)' } : undefined}
                onClick={() => {
                  jumpTo(item.path);
                }}
              >
                <span>{item.label}</span>
                <kbd className="kbd-badge">{item.badge}</kbd>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
