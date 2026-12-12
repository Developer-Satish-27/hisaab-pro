import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, Keyboard, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useShortcuts } from '../../ui/shortcuts';
import { ONBOARDING_STORAGE_KEY } from '../gateway/onboardingStorage';

export function HelpPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { toggleHelp } = useShortcuts();

  const handleShowOnboardingAgain = () => {
    window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
    void navigate('/');
  };

  return (
    <div className="page-card" data-testid="help-legal-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('help.title')}</h1>
          <p className="page-subtitle">{t('help.subtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={toggleHelp}
            data-testid="help-open-shortcuts-btn"
          >
            <Keyboard size={16} aria-hidden="true" />
            <span>{t('header.shortcutsHelp')}</span>
          </button>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={handleShowOnboardingAgain}
            data-testid="help-show-onboarding-btn"
          >
            <RotateCcw size={16} aria-hidden="true" />
            <span>{t('onboarding.showAgainBtn')}</span>
          </button>
        </div>
      </div>

      <div className="settings-stack">
        <section
          className="settings-row"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={18} aria-hidden="true" />
            <h2>{t('help.quickGuideTitle')}</h2>
          </div>
          <ol style={{ margin: '8px 0 0 1.25rem', lineHeight: 1.7 }}>
            <li>{t('onboarding.step1')}</li>
            <li>{t('onboarding.step2')}</li>
            <li>{t('onboarding.step3')}</li>
          </ol>
        </section>

        <section
          className="settings-row"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Keyboard size={18} aria-hidden="true" />
            <h2>{t('help.shortcutsTitle')}</h2>
          </div>
          <p className="page-subtitle">{t('help.shortcutsSummary')}</p>
        </section>

        <section
          className="settings-row"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={18} aria-hidden="true" />
            <h2>{t('help.privacyTitle')}</h2>
          </div>
          <ul style={{ margin: '8px 0 0 1.25rem', lineHeight: 1.7 }}>
            <li>{t('help.privacyPointLocal')}</li>
            <li>{t('help.privacyPointDrive')}</li>
            <li>{t('help.privacyPointBackup')}</li>
          </ul>
        </section>

        <section
          className="settings-row"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={18} aria-hidden="true" />
            <h2>{t('help.termsTitle')}</h2>
          </div>
          <p className="page-subtitle">{t('app.disclaimerBody')}</p>
          <p className="muted-text" style={{ marginTop: 6 }}>
            {t('help.termsWarranty')}
          </p>
        </section>
      </div>
    </div>
  );
}
