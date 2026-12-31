import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CompanyWizardModal } from '../../features/company/CompanyWizardModal';
import { useCompany } from '../../features/company/useCompany';
import { useCtrlBooks } from '../../features/ctrlbooks/useCtrlBooks';
import { useShortcuts, type ShortcutActionId } from '../shortcuts';
import { DesktopSidebar } from './DesktopSidebar';
import { GoToModal } from './GoToModal';
import { Header } from './Header';
import { MobileBottomNav } from './MobileBottomNav';
import { ShortcutsHelpModal } from './ShortcutsHelpModal';
import { StorageSafetyBanners } from './StorageSafetyBanners';

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { activeCompany, openWizard } = useCompany();
  const { openBillModal } = useCtrlBooks();
  const { registerHandlers } = useShortcuts();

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

    handlers['nav.back'] = () => {
      if (location.pathname !== '/') {
        if (window.history.length > 1) {
          void navigate(-1);
        } else {
          void navigate('/');
        }
      }
    };

    handlers['action.create'] = () => {
      if (activeCompany) {
        openBillModal('tax_invoice');
      } else {
        openWizard();
      }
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
  }, [
    activeCompany,
    location.pathname,
    navigate,
    openBillModal,
    openWizard,
    registerHandlers,
    showActionToast,
  ]);

  const handleMobileQuickAdd = () => {
    if (activeCompany) {
      openBillModal('tax_invoice');
    } else {
      openWizard();
    }
  };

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

      <MobileBottomNav onQuickAdd={handleMobileQuickAdd} />
      <CompanyWizardModal />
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
