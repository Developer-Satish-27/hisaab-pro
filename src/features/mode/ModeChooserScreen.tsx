import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, CheckCircle2, LogOut, ShieldCheck, Store } from 'lucide-react';
import { changeAppLanguage } from '../../i18n';
import { useAuthOptional } from '../auth/useAuth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAppMode } from './useAppMode';

export function ModeChooserScreen() {
  const { t, i18n } = useTranslation();
  const auth = useAuthOptional();
  const { hasExistingCompanies, selectMode } = useAppMode();
  const [highlighted, setHighlighted] = useState<'company' | 'simple'>(() =>
    hasExistingCompanies ? 'company' : 'simple'
  );

  const currentLang = i18n.language === 'hi' ? 'hi' : 'en';

  return (
    <div
      className="paper-ledger-bg min-h-screen w-full px-3 py-5 sm:px-6 sm:py-8"
      data-testid="mode-chooser-screen"
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        {/* Top bar with brand + prominent Hindi/English toggle */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-sm">
          <div className="flex items-center gap-2.5" data-testid="mode-chooser-brand">
            <span className="text-lg font-bold text-primary">{t('app.name')}</span>
            <Badge variant="secondary" className="text-xs">
              {t('app.phaseBadge')}
            </Badge>
          </div>

          <div
            className="lang-toggle-group"
            role="group"
            aria-label={t('header.languageLabel')}
            data-testid="mode-lang-switcher"
          >
            <button
              type="button"
              className={`lang-toggle-btn${currentLang === 'hi' ? ' is-selected' : ''}`}
              aria-pressed={currentLang === 'hi'}
              onClick={() => void changeAppLanguage('hi')}
              data-testid="mode-lang-hi"
            >
              हिन्दी
            </button>
            <button
              type="button"
              className={`lang-toggle-btn${currentLang === 'en' ? ' is-selected' : ''}`}
              aria-pressed={currentLang === 'en'}
              onClick={() => void changeAppLanguage('en')}
              data-testid="mode-lang-en"
            >
              EN
            </button>
          </div>
          {auth?.session && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              onClick={auth.signOut}
              data-testid="mode-signout-btn"
            >
              <LogOut className="mr-1.5 size-4" aria-hidden="true" />
              <span>{t('auth.signOutBtn')}</span>
            </Button>
          )}
        </header>

        {/* Main Prompt Heading */}
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {t('modeChooser.title')}
          </h1>
          <p className="mx-auto max-w-2xl text-sm text-muted-foreground sm:text-base">
            {t('modeChooser.subtitle')}
          </p>
        </div>

        {hasExistingCompanies && (
          <div
            className="opening-summary-banner is-balanced flex items-center justify-center gap-2 text-center text-sm"
            role="status"
            data-testid="mode-existing-data-banner"
          >
            <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
            <span>{t('modeChooser.existingDataNotice')}</span>
          </div>
        )}

        {/* Two Full-Screen Touch Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Card 1: Company ke liye */}
          <Card
            className={`flex flex-col justify-between border-2 transition-all ${
              highlighted === 'company'
                ? 'border-primary bg-card shadow-md ring-2 ring-primary/20'
                : 'border-border bg-card/95'
            }`}
            onMouseEnter={() => {
              setHighlighted('company');
            }}
            data-testid="mode-card-company"
          >
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Building2 className="size-6" aria-hidden="true" />
                </div>
                {hasExistingCompanies ? (
                  <Badge variant="default" className="gap-1">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    {t('modeChooser.companyRecommendedBadge')}
                  </Badge>
                ) : (
                  <Badge variant="outline">{t('modeChooser.companyTag')}</Badge>
                )}
              </div>
              <CardTitle className="text-xl font-bold text-foreground">
                {t('modeChooser.companyTitle')}
              </CardTitle>
              <CardDescription className="text-sm leading-relaxed text-muted-foreground">
                {t('modeChooser.companyDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground">{t('modeChooser.companyHint')}</p>
              <Button
                type="button"
                variant={hasExistingCompanies ? 'default' : 'outline'}
                className="min-h-[48px] w-full text-base font-semibold"
                onClick={() => {
                  selectMode('company');
                }}
                data-testid="mode-select-company-btn"
              >
                {t('modeChooser.companyCta')}
              </Button>
            </CardContent>
          </Card>

          {/* Card 2: Apne liye / Dukaan / Service ke liye (Aasaan Mode) */}
          <Card
            className={`flex flex-col justify-between border-2 transition-all ${
              highlighted === 'simple'
                ? 'border-primary bg-card shadow-md ring-2 ring-primary/20'
                : 'border-border bg-card/95'
            }`}
            onMouseEnter={() => {
              setHighlighted('simple');
            }}
            data-testid="mode-card-simple"
          >
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex size-12 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  <Store className="size-6" aria-hidden="true" />
                </div>
                <Badge variant="secondary">{t('modeChooser.simpleTag')}</Badge>
              </div>
              <CardTitle className="text-xl font-bold text-foreground">
                {t('modeChooser.simpleTitle')}
              </CardTitle>
              <CardDescription className="text-sm leading-relaxed text-muted-foreground">
                {t('modeChooser.simpleDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted-foreground">{t('modeChooser.simpleHint')}</p>
              <Button
                type="button"
                variant={hasExistingCompanies ? 'outline' : 'default'}
                className="min-h-[48px] w-full text-base font-semibold"
                onClick={() => {
                  selectMode('simple');
                }}
                data-testid="mode-select-simple-btn"
              >
                {t('modeChooser.simpleCta')}
              </Button>
            </CardContent>
          </Card>
        </div>

        <p className="text-center text-xs text-muted-foreground">{t('modeChooser.footerNote')}</p>
      </div>
    </div>
  );
}
