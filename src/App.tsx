import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CompanyProvider } from './features/company/CompanyContext';
import { AuthProvider } from './features/auth/AuthContext';
import { useAuth } from './features/auth/useAuth';
import { useCompany } from './features/company/useCompany';
import { CtrlBooksProvider } from './features/ctrlbooks/CtrlBooksContext';
import { AppModeProvider } from './features/mode/AppModeContext';
import { useAppMode } from './features/mode/useAppMode';
import { hydrateLicenseState } from './license/licenseService';
import { AppLockProvider } from './features/security/AppLockContext';
import { AppLockOverlay } from './features/security/AppLockOverlay';
import { AppShell } from './ui/components/AppShell';
import { ErrorBoundary } from './ui/components/ErrorBoundary';
import { ShortcutProvider } from './ui/shortcuts';
import { ThemeProvider } from './ui/theme/ThemeContext';

const CompaniesPage = lazy(() =>
  import('./features/company/CompaniesPage').then((m) => ({ default: m.CompaniesPage }))
);
const BackupRestorePage = lazy(() =>
  import('./features/backup/BackupRestorePage').then((m) => ({ default: m.BackupRestorePage }))
);
const UpgradePage = lazy(() =>
  import('./features/license/UpgradePage').then((m) => ({ default: m.UpgradePage }))
);
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const HelpPage = lazy(() =>
  import('./features/help/HelpPage').then((m) => ({ default: m.HelpPage }))
);
const ModeChooserScreen = lazy(() =>
  import('./features/mode/ModeChooserScreen').then((m) => ({ default: m.ModeChooserScreen }))
);
const AuthGateScreen = lazy(() =>
  import('./features/auth/AuthGateScreen').then((m) => ({ default: m.AuthGateScreen }))
);
const AiAssistantWidget = lazy(() =>
  import('./features/assistant/AiAssistantWidget').then((m) => ({ default: m.AiAssistantWidget }))
);
const SimpleModeShell = lazy(() =>
  import('./features/simple/SimpleModeShell').then((m) => ({ default: m.SimpleModeShell }))
);
const CtrlDashboardPage = lazy(() =>
  import('./features/ctrlbooks/CtrlDashboardPage').then((m) => ({ default: m.CtrlDashboardPage }))
);
const CtrlTeamPage = lazy(() =>
  import('./features/ctrlbooks/CtrlTeamPage').then((m) => ({ default: m.CtrlTeamPage }))
);
const CtrlCompanyBankPage = lazy(() =>
  import('./features/ctrlbooks/CtrlCompanyBankPage').then((m) => ({
    default: m.CtrlCompanyBankPage,
  }))
);
const CtrlAllPartiesPage = lazy(() =>
  import('./features/ctrlbooks/CtrlPartiesAndCatalogPages').then((m) => ({
    default: m.CtrlAllPartiesPage,
  }))
);
const CtrlItemsInventoryPage = lazy(() =>
  import('./features/ctrlbooks/CtrlPartiesAndCatalogPages').then((m) => ({
    default: m.CtrlItemsInventoryPage,
  }))
);
const CtrlPartiesWithoutBillsPage = lazy(() =>
  import('./features/ctrlbooks/CtrlPartiesAndCatalogPages').then((m) => ({
    default: m.CtrlPartiesWithoutBillsPage,
  }))
);
const CtrlUpcomingRenewalPage = lazy(() =>
  import('./features/ctrlbooks/CtrlPartiesAndCatalogPages').then((m) => ({
    default: m.CtrlUpcomingRenewalPage,
  }))
);
const CtrlLostPartiesPage = lazy(() =>
  import('./features/ctrlbooks/CtrlPartiesAndCatalogPages').then((m) => ({
    default: m.CtrlLostPartiesPage,
  }))
);
const CtrlAllBillsPage = lazy(() =>
  import('./features/ctrlbooks/CtrlBillsPages').then((m) => ({ default: m.CtrlAllBillsPage }))
);
const CtrlProformaPage = lazy(() =>
  import('./features/ctrlbooks/CtrlBillsPages').then((m) => ({ default: m.CtrlProformaPage }))
);
const CtrlBooksGlobalModals = lazy(() =>
  import('./features/ctrlbooks/CtrlBooksModals').then((m) => ({
    default: m.CtrlBooksGlobalModals,
  }))
);

function RouteLoadingFallback() {
  const { t } = useTranslation();
  return (
    <div className="page-card" role="status" aria-live="polite">
      <p className="page-subtitle">{t('common.loading')}</p>
    </div>
  );
}

export function AppRoutes() {
  const { activeCompany } = useCompany();
  return (
    <CtrlBooksProvider>
      <AppShell>
        <ErrorBoundary scope="route">
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<CtrlDashboardPage />} />
              <Route path="/team" element={<CtrlTeamPage />} />
              <Route path="/company-bank" element={<CtrlCompanyBankPage />} />
              <Route path="/parties" element={<CtrlAllPartiesPage />} />
              <Route path="/items" element={<CtrlItemsInventoryPage />} />
              <Route path="/bills" element={<CtrlAllBillsPage />} />
              <Route path="/proforma" element={<CtrlProformaPage />} />
              <Route path="/parties-without-bills" element={<CtrlPartiesWithoutBillsPage />} />
              <Route path="/renewals" element={<CtrlUpcomingRenewalPage />} />
              <Route path="/lost-parties" element={<CtrlLostPartiesPage />} />
              <Route path="/companies" element={<CompaniesPage />} />
              <Route path="/utilities/backup" element={<BackupRestorePage />} />
              <Route path="/upgrade" element={<UpgradePage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/help" element={<HelpPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <CtrlBooksGlobalModals activeCompany={activeCompany} />
          </Suspense>
        </ErrorBoundary>
      </AppShell>
    </CtrlBooksProvider>
  );
}

function RootModeRouter() {
  const { session } = useAuth();
  const { appMode } = useAppMode();

  if (!session) {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <AuthGateScreen />
      </Suspense>
    );
  }

  let view: React.ReactNode;
  if (!appMode) {
    view = (
      <Suspense fallback={<RouteLoadingFallback />}>
        <ModeChooserScreen />
      </Suspense>
    );
  } else if (appMode === 'simple') {
    view = (
      <Suspense fallback={<RouteLoadingFallback />}>
        <SimpleModeShell />
      </Suspense>
    );
  } else {
    view = <AppRoutes />;
  }

  return (
    <>
      {view}
      <Suspense fallback={null}>
        <AiAssistantWidget />
      </Suspense>
    </>
  );
}

export function App() {
  useEffect(() => {
    void hydrateLicenseState();
  }, []);

  const routerBase = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined;

  return (
    <ThemeProvider>
      <AuthProvider>
        <CompanyProvider>
          <AppModeProvider>
            <AppLockProvider>
              <ShortcutProvider>
                <BrowserRouter basename={routerBase}>
                  <AppLockOverlay />
                  <RootModeRouter />
                </BrowserRouter>
              </ShortcutProvider>
            </AppLockProvider>
          </AppModeProvider>
        </CompanyProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
