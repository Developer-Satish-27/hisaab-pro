import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CompanyWizardModal } from '../../features/company/CompanyWizardModal';
import { VOUCHER_ROUTES } from '../navigation/routes';
import { useShortcuts, type ShortcutActionId } from '../shortcuts';
import { DesktopSidebar } from './DesktopSidebar';
import { GoToModal } from './GoToModal';
import { Header } from './Header';
import { MobileBottomNav } from './MobileBottomNav';
import { ShortcutsHelpModal } from './ShortcutsHelpModal';
import { StorageSafetyBanners } from './StorageSafetyBanners';
import { VoucherPickerModal } from './VoucherPickerModal';

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { registerHandlers } = useShortcuts();

  const [voucherPickerOpen, setVoucherPickerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showActionToast = useCallback(
    (labelKey: string) => {
      setToastMessage(t('shortcuts.actionTriggered', { action: t(labelKey) }));
    },
    [t]
  );

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [toastMessage]);

  useEffect(() => {
    const handlers: Partial<Record<ShortcutActionId, () => void>> = {};

    for (const voucher of VOUCHER_ROUTES) {
      handlers[voucher.shortcutId] = () => {
        setVoucherPickerOpen(false);
        void navigate(voucher.path);
      };
    }

    handlers['nav.back'] = () => {
      if (voucherPickerOpen) {
        setVoucherPickerOpen(false);
        return;
      }
      if (location.pathname !== '/') {
        if (window.history.length > 1) {
          void navigate(-1);
        } else {
          void navigate('/');
        }
      }
    };

    handlers['action.create'] = () => {
      showActionToast('shortcuts.actions.create');
    };
    handlers['action.delete'] = () => {
      showActionToast('shortcuts.actions.delete');
    };
    handlers['action.cancel'] = () => {
      showActionToast('shortcuts.actions.cancel');
    };
    handlers['action.accept'] = () => {
      showActionToast('shortcuts.actions.accept');
    };

    return registerHandlers(handlers);
  }, [location.pathname, navigate, registerHandlers, showActionToast, voucherPickerOpen]);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        {t('nav.skipToContent')}
      </a>

      <DesktopSidebar />

      <div className="app-main-column">
        <Header />

        <main id="main-content" className="app-content" tabIndex={-1}>
          <StorageSafetyBanners />
          {children}
        </main>

        <footer className="app-footer">
          <strong>{t('app.disclaimerTitle')}:</strong> {t('app.disclaimerBody')}{' '}
          <Link to="/help" style={{ textDecoration: 'underline', fontWeight: 600 }}>
            {t('nav.help')}
          </Link>
        </footer>
      </div>

      <MobileBottomNav
        onNewVoucher={() => {
          setVoucherPickerOpen(true);
        }}
      />
      <CompanyWizardModal />
      <VoucherPickerModal
        open={voucherPickerOpen}
        onClose={() => {
          setVoucherPickerOpen(false);
        }}
      />
      <ShortcutsHelpModal />
      <GoToModal />

      {toastMessage && (
        <div
          className="shortcut-toast"
          role="status"
          aria-live="polite"
          data-testid="shortcut-toast"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
