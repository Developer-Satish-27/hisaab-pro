import { useTranslation } from 'react-i18next';
import { BookOpen, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function HelpPage() {
  const { t } = useTranslation();

  return (
    <div className="page-card" data-testid="help-legal-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('help.title')}</h1>
          <p className="page-subtitle">{t('help.subtitle')}</p>
        </div>
      </div>

      <div className="settings-stack">
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <BookOpen size={18} className="text-primary" aria-hidden="true" />
              <span>{t('help.quickGuideTitle')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="m-0 list-decimal space-y-1 pl-5 text-sm leading-relaxed">
              <li>{t('onboarding.step1')}</li>
              <li>{t('onboarding.step2')}</li>
              <li>{t('onboarding.step3')}</li>
            </ol>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <ShieldCheck size={18} className="text-primary" aria-hidden="true" />
              <span>{t('help.privacyTitle')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="m-0 list-disc space-y-1 pl-5 text-sm leading-relaxed">
              <li>{t('help.privacyPointLocal')}</li>
              <li>{t('help.privacyPointDrive')}</li>
              <li>{t('help.privacyPointBackup')}</li>
            </ul>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <ShieldAlert
                size={18}
                className="text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <span>{t('help.termsTitle')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="page-subtitle m-0">{t('app.disclaimerBody')}</p>
            <p className="muted-text mt-1.5">{t('help.termsWarranty')}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
