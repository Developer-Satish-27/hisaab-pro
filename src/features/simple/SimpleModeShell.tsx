import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Landmark,
  LogOut,
  Package,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Trash2,
  User,
  Wallet,
} from 'lucide-react';
import { formatDisplayDate } from '../../core/dates';
import { formatINR } from '../../core/money';
import {
  clearSimpleDemoData,
  loadSimpleWorkspaceSnapshot,
  markSimpleTourDone,
  seedSimpleDemoData,
  type SimpleWorkspaceSnapshot,
} from '../../data/repositories/simpleWorkspaceRepository';
import { changeAppLanguage } from '../../i18n';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAppMode } from '../mode/useAppMode';
import { useAuthOptional } from '../auth/useAuth';
import { SimpleCashBookView } from './SimpleCashBookView';
import { SimpleItemsView } from './SimpleItemsView';
import { SimpleMoneyForm } from './SimpleMoneyForm';
import { SimpleTradeForm } from './SimpleTradeForm';

const LazySimpleBankPage = lazy(async () => {
  const m = await import('./SimpleBankPage');
  return { default: m.SimpleBankPage };
});

const LazySimpleManualPage = lazy(async () => {
  const m = await import('./SimpleManualPage');
  return { default: m.SimpleManualPage };
});

const LazyProfileModal = lazy(() =>
  import('../auth/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);

export type SimpleSubView =
  'home' | 'sale' | 'purchase' | 'receipt' | 'payment' | 'cashbook' | 'items' | 'bank' | 'manual';

const TOUR_STEPS = [1, 2, 3, 4] as const;

export function SimpleModeShell() {
  const { t, i18n } = useTranslation();
  const { openModeChooser } = useAppMode();
  const auth = useAuthOptional();
  const [snapshot, setSnapshot] = useState<SimpleWorkspaceSnapshot | null>(null);
  const [view, setView] = useState<SimpleSubView>('home');
  const [banner, setBanner] = useState<string | null>(null);
  const [tourStep, setTourStep] = useState<number>(1);
  const [busyDemo, setBusyDemo] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const reload = useCallback(async () => {
    const next = await loadSimpleWorkspaceSnapshot();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const currentLang = i18n.language === 'hi' ? 'hi' : 'en';

  const handleSavedAndReturn = async (msg: string) => {
    await reload();
    setBanner(msg);
    setView('home');
  };

  const handleDemoToggle = async () => {
    if (!snapshot) return;
    setBusyDemo(true);
    try {
      if (snapshot.demoActive) {
        await clearSimpleDemoData(snapshot.workspace.dbName);
        setBanner(t('simple.demo.clearedSuccess'));
      } else {
        await seedSimpleDemoData(snapshot.todayIso);
        setBanner(t('simple.demo.loadedSuccess'));
      }
      await reload();
    } finally {
      setBusyDemo(false);
    }
  };

  const handleTourNext = async () => {
    if (!snapshot) return;
    if (tourStep < TOUR_STEPS.length) {
      setTourStep((s) => s + 1);
      return;
    }
    await markSimpleTourDone(snapshot.workspace.dbName, true);
    await reload();
  };

  const handleTourSkip = async () => {
    if (!snapshot) return;
    await markSimpleTourDone(snapshot.workspace.dbName, true);
    await reload();
  };

  const entryLabel = (code: string): string => {
    if (code === 'SALES') return t('simple.actions.saleShort');
    if (code === 'PURCHASE') return t('simple.actions.purchaseShort');
    if (code === 'RECEIPT') return t('simple.actions.receiptShort');
    if (code === 'PAYMENT') return t('simple.actions.paymentShort');
    return code;
  };

  return (
    <div
      className="paper-ledger-bg min-h-screen w-full overflow-x-hidden px-3 py-4 sm:px-6"
      data-testid="simple-mode-shell"
    >
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-3 shadow-sm sm:px-4">
          <button
            type="button"
            className="flex min-h-[44px] items-center gap-2 text-left"
            onClick={() => {
              setView('home');
            }}
          >
            <Store className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="font-bold text-foreground">{t('simple.appTitle')}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <div className="lang-toggle-group" role="group" aria-label={t('header.languageLabel')}>
              <button
                type="button"
                className={`lang-toggle-btn${currentLang === 'hi' ? ' is-selected' : ''}`}
                onClick={() => void changeAppLanguage('hi')}
                data-testid="simple-lang-hi"
              >
                हिन्दी
              </button>
              <button
                type="button"
                className={`lang-toggle-btn${currentLang === 'en' ? ' is-selected' : ''}`}
                onClick={() => void changeAppLanguage('en')}
                data-testid="simple-lang-en"
              >
                EN
              </button>
            </div>
            <Button
              type="button"
              variant={view === 'manual' ? 'default' : 'outline'}
              className="min-h-[44px] px-3"
              onClick={() => {
                setView((prev) => (prev === 'manual' ? 'home' : 'manual'));
              }}
              data-testid="simple-manual-btn"
            >
              <BookOpen className="mr-1.5 size-4" aria-hidden="true" />
              <span>{t('simple.helpManualBtn')}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] px-3"
              onClick={openModeChooser}
              data-testid="simple-change-mode-btn"
            >
              <ArrowLeftRight className="mr-1.5 size-4" aria-hidden="true" />
              <span>{t('modeChooser.changeModeBtn')}</span>
            </Button>
            {auth?.session && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] gap-1.5 px-3"
                  onClick={() => {
                    setProfileOpen(true);
                  }}
                  aria-label={t('auth.profileTitle')}
                  data-testid="simple-profile-btn"
                >
                  {auth.session.avatarDataUrl ? (
                    <img
                      src={auth.session.avatarDataUrl}
                      alt={auth.session.fullName}
                      className="size-5 rounded-full object-cover"
                    />
                  ) : (
                    <User className="size-4" aria-hidden="true" />
                  )}
                  <span className="max-w-[90px] truncate text-xs font-semibold">
                    {auth.session.fullName}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] px-3"
                  onClick={auth.signOut}
                  aria-label={t('auth.signOutBtn')}
                  data-testid="simple-signout-btn"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
        </header>

        {profileOpen && (
          <Suspense fallback={null}>
            <LazyProfileModal
              onClose={() => {
                setProfileOpen(false);
              }}
            />
          </Suspense>
        )}

        {banner && (
          <div
            className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
            role="status"
            data-testid="simple-status-banner"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>{banner}</span>
            </div>
            <button
              type="button"
              className="min-h-[36px] px-2 text-xs font-semibold underline"
              onClick={() => {
                setBanner(null);
              }}
            >
              ✕
            </button>
          </div>
        )}

        {!snapshot ? (
          <Card className="border-border">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {t('common.loading')}
            </CardContent>
          </Card>
        ) : view === 'sale' ? (
          <SimpleTradeForm
            kind="sale"
            snapshot={snapshot}
            onSaved={(msg) => void handleSavedAndReturn(msg)}
            onCancel={() => {
              setView('home');
            }}
            onPartiesUpdated={reload}
          />
        ) : view === 'purchase' ? (
          <SimpleTradeForm
            kind="purchase"
            snapshot={snapshot}
            onSaved={(msg) => void handleSavedAndReturn(msg)}
            onCancel={() => {
              setView('home');
            }}
            onPartiesUpdated={reload}
          />
        ) : view === 'receipt' ? (
          <SimpleMoneyForm
            kind="receipt"
            snapshot={snapshot}
            onSaved={(msg) => void handleSavedAndReturn(msg)}
            onCancel={() => {
              setView('home');
            }}
            onPartiesUpdated={reload}
          />
        ) : view === 'payment' ? (
          <SimpleMoneyForm
            kind="payment"
            snapshot={snapshot}
            onSaved={(msg) => void handleSavedAndReturn(msg)}
            onCancel={() => {
              setView('home');
            }}
            onPartiesUpdated={reload}
          />
        ) : view === 'cashbook' ? (
          <SimpleCashBookView
            snapshot={snapshot}
            onBack={() => {
              setView('home');
            }}
            onNavigate={(next) => {
              setView(next);
            }}
          />
        ) : view === 'items' ? (
          <SimpleItemsView
            snapshot={snapshot}
            onBack={() => {
              setView('home');
            }}
            onChanged={async (msg) => {
              setBanner(msg);
              await reload();
            }}
          />
        ) : view === 'bank' ? (
          <Suspense
            fallback={
              <Card className="border-border">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  {t('common.loading')}
                </CardContent>
              </Card>
            }
          >
            <LazySimpleBankPage
              snapshot={snapshot}
              onBack={() => {
                setView('home');
              }}
              onChanged={async (msg) => {
                setBanner(msg);
                await reload();
              }}
            />
          </Suspense>
        ) : view === 'manual' ? (
          <Suspense
            fallback={
              <Card className="border-border">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  {t('common.loading')}
                </CardContent>
              </Card>
            }
          >
            <LazySimpleManualPage
              onBack={() => {
                setView('home');
              }}
            />
          </Suspense>
        ) : (
          <div className="space-y-4" data-testid="simple-home-view">
            {/* Guided 4-step tour for first-time users */}
            {!snapshot.tourDone && (
              <Card
                className="border-primary/40 bg-primary/5 shadow-sm"
                data-testid="simple-guided-tour"
              >
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="default" className="gap-1">
                      <BookOpen className="size-3" aria-hidden="true" />
                      {t('simple.tour.badge', { step: tourStep, total: TOUR_STEPS.length })}
                    </Badge>
                    <button
                      type="button"
                      className="min-h-[36px] text-xs font-medium text-muted-foreground underline"
                      onClick={() => void handleTourSkip()}
                      data-testid="simple-tour-skip"
                    >
                      {t('simple.tour.skip')}
                    </button>
                  </div>
                  <h2 className="font-bold text-foreground">
                    {t(`simple.tour.step${String(tourStep)}Title`)}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {t(`simple.tour.step${String(tourStep)}Body`)}
                  </p>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      className="min-h-[44px]"
                      onClick={() => void handleTourNext()}
                      data-testid="simple-tour-next"
                    >
                      {tourStep < TOUR_STEPS.length
                        ? t('simple.tour.next')
                        : t('simple.tour.finish')}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* 5 Daily Dashboard Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Card className="border-border shadow-sm">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">{t('simple.metrics.todaySales')}</p>
                  <p
                    className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-300"
                    data-testid="metric-today-sales"
                  >
                    {formatINR(snapshot.todaySalesPaise)}
                  </p>
                </CardContent>
              </Card>

              <Card className="border-border shadow-sm">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">
                    {t('simple.metrics.todayPurchase')}
                  </p>
                  <p
                    className="mt-1 text-lg font-bold text-amber-700 dark:text-amber-300"
                    data-testid="metric-today-purchase"
                  >
                    {formatINR(snapshot.todayPurchasePaise)}
                  </p>
                </CardContent>
              </Card>

              <Card className="border-border shadow-sm">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">{t('simple.metrics.cashBalance')}</p>
                  <p className="mt-1 text-lg font-bold text-foreground" data-testid="metric-cash">
                    {formatINR(snapshot.cashBalancePaise)}
                  </p>
                </CardContent>
              </Card>

              <Card className="border-border shadow-sm">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">{t('simple.metrics.receivable')}</p>
                  <p
                    className="mt-1 text-lg font-bold text-primary"
                    data-testid="metric-receivable"
                  >
                    {formatINR(snapshot.receivablePaise)}
                  </p>
                </CardContent>
              </Card>

              <Card className="col-span-2 border-border shadow-sm sm:col-span-1">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">{t('simple.metrics.payable')}</p>
                  <p
                    className="mt-1 text-lg font-bold text-rose-700 dark:text-rose-300"
                    data-testid="metric-payable"
                  >
                    {formatINR(snapshot.payablePaise)}
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Low stock alert strip if any */}
            {snapshot.lowStockItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setView('items');
                }}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-2.5 text-left text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
              >
                <span className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                  {t('simple.metrics.lowStockAlert', { count: snapshot.lowStockItems.length })}
                </span>
                <span className="text-xs font-semibold underline">{t('simple.actions.items')}</span>
              </button>
            )}

            {/* 7 Primary Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              <Button
                type="button"
                className="h-auto min-h-[64px] flex-col gap-1.5 rounded-xl bg-emerald-600 px-3 py-3 text-white hover:bg-emerald-700"
                onClick={() => {
                  setView('sale');
                }}
                data-testid="simple-btn-sale"
              >
                <ShoppingBag className="size-5" aria-hidden="true" />
                <span className="text-center text-sm font-semibold leading-tight">
                  {t('simple.actions.sale')}
                </span>
              </Button>

              <Button
                type="button"
                className="h-auto min-h-[64px] flex-col gap-1.5 rounded-xl bg-amber-600 px-3 py-3 text-white hover:bg-amber-700"
                onClick={() => {
                  setView('purchase');
                }}
                data-testid="simple-btn-purchase"
              >
                <ShoppingCart className="size-5" aria-hidden="true" />
                <span className="text-center text-sm font-semibold leading-tight">
                  {t('simple.actions.purchase')}
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                className="h-auto min-h-[64px] flex-col gap-1.5 rounded-xl border border-emerald-500/40 px-3 py-3"
                onClick={() => {
                  setView('receipt');
                }}
                data-testid="simple-btn-receipt"
              >
                <ArrowDownLeft className="size-5 text-emerald-600" aria-hidden="true" />
                <span className="text-center text-sm font-semibold leading-tight">
                  {t('simple.actions.receipt')}
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                className="h-auto min-h-[64px] flex-col gap-1.5 rounded-xl border border-rose-500/40 px-3 py-3"
                onClick={() => {
                  setView('payment');
                }}
                data-testid="simple-btn-payment"
              >
                <ArrowUpRight className="size-5 text-rose-600" aria-hidden="true" />
                <span className="text-center text-sm font-semibold leading-tight">
                  {t('simple.actions.payment')}
                </span>
              </Button>

              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-[64px] flex-col gap-1.5 rounded-xl bg-card px-3 py-3"
                onClick={() => {
                  setView('cashbook');
                }}
                data-testid="simple-btn-cashbook"
              >
                <Wallet className="size-5 text-primary" aria-hidden="true" />
                <span className="text-center text-sm font-semibold leading-tight">
                  {t('simple.actions.cashbook')}
                </span>
              </Button>

              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-[64px] flex-col gap-1.5 rounded-xl bg-card px-3 py-3"
                onClick={() => {
                  setView('items');
                }}
                data-testid="simple-btn-items"
              >
                <Package className="size-5 text-primary" aria-hidden="true" />
                <span className="text-center text-sm font-semibold leading-tight">
                  {t('simple.actions.items')}
                </span>
              </Button>

              <Button
                type="button"
                variant="outline"
                className="col-span-2 h-auto min-h-[64px] flex-col gap-1.5 rounded-xl bg-card px-3 py-3 sm:col-span-1"
                onClick={() => {
                  setView('bank');
                }}
                data-testid="simple-btn-bank"
              >
                <Landmark className="size-5 text-primary" aria-hidden="true" />
                <span className="text-center text-sm font-semibold leading-tight">
                  {t('simple.actions.bank')}
                </span>
              </Button>
            </div>

            {/* Who owes / Whom you owe summary pills (when non-empty) */}
            {(snapshot.receivables.length > 0 || snapshot.payables.length > 0) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {snapshot.receivables.length > 0 && (
                  <Card className="border-border shadow-sm">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-semibold">
                        {t('simple.metrics.whoOwesTitle')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-1.5 text-sm">
                      {snapshot.receivables.slice(0, 5).map((r) => (
                        <div key={r.ledger.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{r.ledger.name}</span>
                          <span className="shrink-0 font-semibold text-primary">
                            {formatINR(r.amountPaise)}
                          </span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

                {snapshot.payables.length > 0 && (
                  <Card className="border-border shadow-sm">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-semibold">
                        {t('simple.metrics.whomYouOweTitle')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-1.5 text-sm">
                      {snapshot.payables.slice(0, 5).map((p) => (
                        <div key={p.ledger.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{p.ledger.name}</span>
                          <span className="shrink-0 font-semibold text-rose-700 dark:text-rose-300">
                            {formatINR(p.amountPaise)}
                          </span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {/* Recent simple entries */}
            <Card className="border-border shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{t('simple.recent.title')}</CardTitle>
              </CardHeader>
              <CardContent>
                {snapshot.recentEntries.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    {t('simple.recent.empty')}
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {snapshot.recentEntries.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline">{entryLabel(entry.voucherTypeCode)}</Badge>
                            <span className="truncate font-medium text-foreground">
                              {entry.partyOrCategoryName}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {formatDisplayDate(entry.dateIso)}
                            {entry.narration ? ` • ${entry.narration}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 font-bold text-foreground">
                          {formatINR(entry.amountPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* 1-Tap Demo Data card */}
            <Card className="border-dashed border-border bg-card/70">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">
                    {snapshot.demoActive ? t('simple.demo.activeLabel') : t('simple.demo.tryLabel')}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {snapshot.demoActive ? t('simple.demo.activeDesc') : t('simple.demo.tryDesc')}
                  </p>
                </div>
                <Button
                  type="button"
                  variant={snapshot.demoActive ? 'destructive' : 'outline'}
                  className="min-h-[44px] shrink-0"
                  disabled={busyDemo}
                  onClick={() => void handleDemoToggle()}
                  data-testid="simple-demo-toggle"
                >
                  {snapshot.demoActive ? (
                    <>
                      <Trash2 className="mr-1.5 size-4" aria-hidden="true" />
                      {t('simple.demo.clearBtn')}
                    </>
                  ) : (
                    <>
                      <Sparkles className="mr-1.5 size-4" aria-hidden="true" />
                      {t('simple.demo.loadBtn')}
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
