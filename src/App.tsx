import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CompanyProvider } from './features/company/CompanyContext';
import { AuthProvider } from './features/auth/AuthContext';
import { useAuth } from './features/auth/useAuth';
import { useCompany } from './features/company/useCompany';
import { CtrlBooksProvider } from './features/ctrlbooks/CtrlBooksContext';
import { GatewayPage } from './features/gateway/GatewayPage';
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
const MastersPage = lazy(() =>
  import('./features/masters/MastersPage').then((m) => ({ default: m.MastersPage }))
);
const TransactionsPage = lazy(() =>
  import('./features/vouchers/TransactionsPage').then((m) => ({ default: m.TransactionsPage }))
);
const VouchersPage = lazy(() =>
  import('./features/vouchers/VouchersPage').then((m) => ({ default: m.VouchersPage }))
);
const InvoicePrintPage = lazy(() =>
  import('./features/vouchers/InvoicePrintPage').then((m) => ({ default: m.InvoicePrintPage }))
);
const ReportsPage = lazy(() =>
  import('./features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const TrialBalancePage = lazy(() =>
  import('./features/reports/TrialBalancePage').then((m) => ({ default: m.TrialBalancePage }))
);
const ProfitLossPage = lazy(() =>
  import('./features/reports/ProfitLossPage').then((m) => ({ default: m.ProfitLossPage }))
);
const BalanceSheetPage = lazy(() =>
  import('./features/reports/BalanceSheetPage').then((m) => ({ default: m.BalanceSheetPage }))
);
const GroupSummaryPage = lazy(() =>
  import('./features/reports/GroupSummaryPage').then((m) => ({ default: m.GroupSummaryPage }))
);
const CashBankBookPage = lazy(() =>
  import('./features/reports/CashBankBookPage').then((m) => ({ default: m.CashBankBookPage }))
);
const ReceivablesPayablesPage = lazy(() =>
  import('./features/reports/ReceivablesPayablesPage').then((m) => ({
    default: m.ReceivablesPayablesPage,
  }))
);
const PartyStatementPage = lazy(() =>
  import('./features/reports/PartyStatementPage').then((m) => ({ default: m.PartyStatementPage }))
);
const BankReconciliationPage = lazy(() =>
  import('./features/reports/BankReconciliationPage').then((m) => ({
    default: m.BankReconciliationPage,
  }))
);
const DayBookPage = lazy(() =>
  import('./features/reports/DayBookPage').then((m) => ({ default: m.DayBookPage }))
);
const LedgerVouchersPage = lazy(() =>
  import('./features/reports/LedgerVouchersPage').then((m) => ({ default: m.LedgerVouchersPage }))
);
const StockSummaryPage = lazy(() =>
  import('./features/reports/StockSummaryPage').then((m) => ({ default: m.StockSummaryPage }))
);
const StockItemLedgerPage = lazy(() =>
  import('./features/reports/StockItemLedgerPage').then((m) => ({ default: m.StockItemLedgerPage }))
);
const GodownStockPage = lazy(() =>
  import('./features/reports/GodownStockPage').then((m) => ({ default: m.GodownStockPage }))
);
const GstSummaryPage = lazy(() =>
  import('./features/reports/GstSummaryPage').then((m) => ({ default: m.GstSummaryPage }))
);
const Gstr1SummaryPage = lazy(() =>
  import('./features/reports/Gstr1SummaryPage').then((m) => ({ default: m.Gstr1SummaryPage }))
);
const Gstr3bSummaryPage = lazy(() =>
  import('./features/reports/Gstr3bSummaryPage').then((m) => ({ default: m.Gstr3bSummaryPage }))
);
const TdsReportsPage = lazy(() =>
  import('./features/reports/TdsReportsPage').then((m) => ({ default: m.TdsReportsPage }))
);
const UtilitiesPage = lazy(() =>
  import('./features/utilities/UtilitiesPage').then((m) => ({ default: m.UtilitiesPage }))
);
const ImportExportPage = lazy(() =>
  import('./features/import-export/ImportExportPage').then((m) => ({ default: m.ImportExportPage }))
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
              <Route path="/accounting-gateway" element={<GatewayPage />} />
              <Route path="/companies" element={<CompaniesPage />} />
              <Route path="/masters" element={<MastersPage />} />
              <Route path="/transactions" element={<TransactionsPage />} />
              <Route path="/vouchers" element={<VouchersPage />} />
              <Route path="/vouchers/edit/:voucherId" element={<VouchersPage />} />
              <Route path="/vouchers/print/:voucherId" element={<InvoicePrintPage />} />
              <Route path="/vouchers/:voucherType" element={<VouchersPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/reports/trial-balance" element={<TrialBalancePage />} />
              <Route path="/reports/profit-loss" element={<ProfitLossPage />} />
              <Route path="/reports/balance-sheet" element={<BalanceSheetPage />} />
              <Route path="/reports/group-summary" element={<GroupSummaryPage />} />
              <Route path="/reports/group-summary/:groupId" element={<GroupSummaryPage />} />
              <Route path="/reports/cash-book" element={<CashBankBookPage kind="cash" />} />
              <Route path="/reports/bank-book" element={<CashBankBookPage kind="bank" />} />
              <Route
                path="/reports/receivables"
                element={<ReceivablesPayablesPage kind="receivables" />}
              />
              <Route
                path="/reports/payables"
                element={<ReceivablesPayablesPage kind="payables" />}
              />
              <Route path="/reports/party-statement" element={<PartyStatementPage />} />
              <Route path="/reports/bank-reconciliation" element={<BankReconciliationPage />} />
              <Route path="/reports/day-book" element={<DayBookPage />} />
              <Route path="/reports/ledger-vouchers" element={<LedgerVouchersPage />} />
              <Route path="/reports/stock-summary" element={<StockSummaryPage />} />
              <Route path="/reports/stock-item" element={<StockItemLedgerPage />} />
              <Route path="/reports/stock-item/:stockItemId" element={<StockItemLedgerPage />} />
              <Route path="/reports/godowns" element={<GodownStockPage />} />
              <Route path="/reports/gst-summary" element={<GstSummaryPage />} />
              <Route path="/reports/gstr-1" element={<Gstr1SummaryPage />} />
              <Route path="/reports/gstr-3b" element={<Gstr3bSummaryPage />} />
              <Route path="/reports/tds" element={<TdsReportsPage />} />
              <Route path="/utilities" element={<UtilitiesPage />} />
              <Route path="/utilities/import-export" element={<ImportExportPage />} />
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

  if (appMode === null) {
    return (
      <>
        <Suspense fallback={<RouteLoadingFallback />}>
          <ModeChooserScreen />
        </Suspense>
        <Suspense fallback={null}>
          <AiAssistantWidget />
        </Suspense>
      </>
    );
  }

  if (appMode === 'simple') {
    return (
      <>
        <Suspense fallback={<RouteLoadingFallback />}>
          <SimpleModeShell />
        </Suspense>
        <Suspense fallback={null}>
          <AiAssistantWidget />
        </Suspense>
      </>
    );
  }

  return (
    <>
      <AppRoutes />
      <AppLockOverlay />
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

  return (
    <ErrorBoundary scope="global">
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <ThemeProvider>
          <AuthProvider>
            <CompanyProvider>
              <AppModeProvider>
                <AppLockProvider>
                  <ShortcutProvider>
                    <RootModeRouter />
                  </ShortcutProvider>
                </AppLockProvider>
              </AppModeProvider>
            </CompanyProvider>
          </AuthProvider>
        </ThemeProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
