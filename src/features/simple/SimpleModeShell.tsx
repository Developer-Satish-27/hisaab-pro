import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, Store } from 'lucide-react';
import type { CompanyRecord } from '../../accounting/types';
import { getOrCreateSimpleWorkspace } from '../../data/repositories';
import { changeAppLanguage } from '../../i18n';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAppMode } from '../mode/useAppMode';

export function SimpleModeShell() {
  const { t, i18n } = useTranslation();
  const { openModeChooser } = useAppMode();
  const [workspace, setWorkspace] = useState<CompanyRecord | null>(null);

  useEffect(() => {
    let active = true;
    void getOrCreateSimpleWorkspace().then((ws) => {
      if (active) setWorkspace(ws);
    });
    return () => {
      active = false;
    };
  }, []);

  const currentLang = i18n.language === 'hi' ? 'hi' : 'en';

  return (
    <div
      className="paper-ledger-bg min-h-screen w-full px-3 py-4 sm:px-6"
      data-testid="simple-mode-shell"
    >
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
          <div className="flex items-center gap-2">
            <Store className="size-5 text-primary" aria-hidden="true" />
            <span className="font-bold text-foreground">{t('simple.appTitle')}</span>
          </div>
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
              variant="outline"
              className="min-h-[44px] px-3"
              onClick={openModeChooser}
              data-testid="simple-change-mode-btn"
            >
              <ArrowLeftRight className="mr-1.5 size-4" aria-hidden="true" />
              <span>{t('modeChooser.changeModeBtn')}</span>
            </Button>
          </div>
        </header>

        <Card className="border-border">
          <CardHeader>
            <CardTitle>{t('simple.homeTitle')}</CardTitle>
            <CardDescription>
              {workspace ? workspace.name : t('common.loading')} — {t('simple.workspaceIsolated')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{t('simple.homeSubtitle')}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
