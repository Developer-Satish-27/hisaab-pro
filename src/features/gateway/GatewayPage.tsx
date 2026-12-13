import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, Sparkles } from 'lucide-react';
import { GATEWAY_NAV_ITEMS, VOUCHER_ROUTES } from '../../ui/navigation/routes';
import { useCompany } from '../company/useCompany';
import { dismissOnboarding, isOnboardingDismissed } from './onboardingStorage';
import { GatewayHeroVisual } from './GatewayHeroVisual';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AnimatedShinyText } from '@/components/ui/animated-shiny-text';
import { Marquee } from '@/components/ui/marquee';
import { Spotlight } from '@/components/ui/spotlight';

const LazyBackgroundBeams = lazy(() => import('./LazyBackgroundBeams'));
const LazyTextGenerateEffect = lazy(() => import('./LazyTextGenerateEffect'));

const TRUST_KEYS = [
  'routes.gateway.trustItem1',
  'routes.gateway.trustItem2',
  'routes.gateway.trustItem3',
  'routes.gateway.trustItem4',
  'routes.gateway.trustItem5',
  'routes.gateway.trustItem6',
] as const;

export function GatewayPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { activeCompany, loading, openWizard, refreshCompanies } = useCompany();

  const [onboardingHidden, setOnboardingHidden] = useState<boolean>(() => isOnboardingDismissed());
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const kickerNoteRef = useRef<HTMLSpanElement | null>(null);
  const subtitleNoteRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cleanups: Array<() => void> = [];

    if (typeof window === 'undefined' || typeof ResizeObserver === 'undefined') {
      return;
    }

    void import('rough-notation')
      .then(({ annotate }) => {
        if (cancelled) return;
        const animate = !prefersReducedMotion;
        if (kickerNoteRef.current) {
          const a1 = annotate(kickerNoteRef.current, {
            type: 'underline',
            color: '#d97706',
            strokeWidth: 2,
            padding: 2,
            animate,
            animationDuration: 650,
          });
          a1.show();
          cleanups.push(() => {
            a1.remove();
          });
        }
        if (subtitleNoteRef.current) {
          const a2 = annotate(subtitleNoteRef.current, {
            type: 'highlight',
            color: 'rgba(16, 185, 129, 0.22)',
            multiline: true,
            animate,
            animationDuration: 750,
          });
          a2.show();
          cleanups.push(() => {
            a2.remove();
          });
        }
      })
      .catch(() => {
        // Ignore annotation failures cleanly in limited environments
      });

    return () => {
      cancelled = true;
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, [i18n.language, prefersReducedMotion]);

  const sectionItems = GATEWAY_NAV_ITEMS.filter((item) => item.id !== 'gateway');

  const handleSkipOnboarding = () => {
    dismissOnboarding();
    setOnboardingHidden(true);
  };

  const handleCreateDemoCompany = async () => {
    if (seedingDemo) return;
    setSeedingDemo(true);
    setDemoNotice(null);
    try {
      const { seedSampleDemoCompany } = await import('../../data/repositories/sampleCompanySeeder');
      const created = await seedSampleDemoCompany();
      await refreshCompanies();
      setDemoNotice(t('onboarding.demoCreated', { name: created.name }));
    } finally {
      setSeedingDemo(false);
    }
  };

  return (
    <div className="page-card space-y-5">
      <section className="paper-ledger-bg relative overflow-hidden rounded-xl border border-border p-4 shadow-sm sm:p-6">
        {!prefersReducedMotion && (
          <>
            <Spotlight
              className="-top-32 left-0 opacity-60 md:-top-24 md:left-28"
              fill="var(--accent-primary)"
            />
            <Suspense fallback={null}>
              <LazyBackgroundBeams className="opacity-30 dark:opacity-45" />
            </Suspense>
          </>
        )}

        <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/85 px-3 py-1 backdrop-blur-xs">
              <span ref={kickerNoteRef} className="font-handwriting text-sm font-bold text-primary">
                {t('routes.gateway.heroKicker')}
              </span>
              <span className="text-muted-foreground" aria-hidden="true">
                •
              </span>
              <AnimatedShinyText className="mx-0 text-xs font-semibold">
                {t('app.phaseBadge')}
              </AnimatedShinyText>
            </div>

            <h1 className="page-title text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              <Suspense fallback={<span>{t('routes.gateway.title')}</span>}>
                <LazyTextGenerateEffect words={t('routes.gateway.title')} />
              </Suspense>
            </h1>

            <p className="page-subtitle max-w-2xl text-sm sm:text-base">
              <span ref={subtitleNoteRef} className="font-semibold text-foreground">
                {t('routes.gateway.heroHighlight')}
              </span>{' '}
              — {t('routes.gateway.subtitle')}
            </p>

            {!loading && !activeCompany && (
              <div className="toolbar-actions pt-1">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] px-4"
                  disabled={seedingDemo}
                  onClick={() => void handleCreateDemoCompany()}
                  data-testid="try-demo-company-btn"
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>{t('onboarding.tryDemoBtn')}</span>
                </Button>
                <Button
                  type="button"
                  variant="default"
                  className="min-h-[44px] px-4"
                  onClick={openWizard}
                >
                  {t('routes.companies.createBtn')}
                </Button>
              </div>
            )}
          </div>

          <GatewayHeroVisual />
        </div>

        <div className="relative z-10 mt-4 overflow-hidden border-t border-border/70 pt-3">
          <Marquee
            pauseOnHover
            className="p-0 [--duration:28s] motion-reduce:[--duration:0s]"
            repeat={2}
          >
            {TRUST_KEYS.map((key) => (
              <Badge key={key} variant="secondary" className="h-7 px-3 text-xs font-medium">
                {t(key)}
              </Badge>
            ))}
          </Marquee>
        </div>
      </section>

      {demoNotice && (
        <div className="placeholder-banner" role="status" data-testid="demo-company-created-banner">
          {demoNotice}
        </div>
      )}

      {!onboardingHidden && (
        <Card
          className="border-border bg-secondary/70"
          aria-labelledby="onboarding-heading"
          data-testid="onboarding-guide-card"
        >
          <CardHeader className="pb-2">
            <div className="toolbar-row">
              <div className="flex items-center gap-2">
                <BookOpen size={18} className="text-primary" aria-hidden="true" />
                <CardTitle id="onboarding-heading" className="text-base font-bold">
                  {t('onboarding.title')}
                </CardTitle>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3"
                onClick={handleSkipOnboarding}
                data-testid="onboarding-skip-btn"
              >
                {t('onboarding.skipBtn')}
              </Button>
            </div>
            <CardDescription>{t('onboarding.subtitle')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="m-0 mb-3 list-decimal space-y-1 pl-5 text-sm leading-relaxed">
              <li>{t('onboarding.step1')}</li>
              <li>{t('onboarding.step2')}</li>
              <li>{t('onboarding.step3')}</li>
            </ol>
            <div className="toolbar-actions">
              <Button
                type="button"
                variant="default"
                className="min-h-[44px] px-4"
                disabled={seedingDemo}
                onClick={() => void handleCreateDemoCompany()}
                data-testid="onboarding-demo-btn"
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>{t('onboarding.tryDemoBtn')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-4"
                onClick={() => void navigate('/help')}
              >
                {t('onboarding.openHelpBtn')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!loading && !activeCompany && (
        <div className="warning-banner" style={{ marginBottom: 16 }}>
          {t('routes.gateway.noCompanyBanner')}
        </div>
      )}

      <section aria-labelledby="gateway-sections-heading">
        <h2 id="gateway-sections-heading" className="shortcut-category-title">
          {t('routes.gateway.sectionsTitle')}
        </h2>
        <div className="card-grid">
          {sectionItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className="quick-tile"
              onClick={() => void navigate(item.path)}
            >
              <span className="truncate">{t(item.labelKey)}</span>
              <Badge variant="outline" className="kbd-badge shrink-0">
                {item.path}
              </Badge>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="gateway-vouchers-heading">
        <h2 id="gateway-vouchers-heading" className="shortcut-category-title">
          {t('routes.gateway.quickVouchers')}
        </h2>
        <div className="card-grid">
          {VOUCHER_ROUTES.map((v) => (
            <button
              key={v.slug}
              type="button"
              className="quick-tile"
              onClick={() => void navigate(v.path)}
            >
              <span className="truncate">{t(v.labelKey)}</span>
              <kbd className="kbd-badge shrink-0">{v.defaultKey}</kbd>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
