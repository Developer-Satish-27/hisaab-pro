import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, Sparkles } from 'lucide-react';
import { GATEWAY_NAV_ITEMS, VOUCHER_ROUTES } from '../../ui/navigation/routes';
import { useCompany } from '../company/useCompany';
import { dismissOnboarding, isOnboardingDismissed } from './onboardingStorage';

export function GatewayPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeCompany, loading, openWizard, refreshCompanies } = useCompany();

  const [onboardingHidden, setOnboardingHidden] = useState<boolean>(() => isOnboardingDismissed());
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);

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
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('routes.gateway.title')}</h1>
          <p className="page-subtitle">{t('routes.gateway.subtitle')}</p>
        </div>
        {!loading && !activeCompany && (
          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-btn"
              disabled={seedingDemo}
              onClick={() => void handleCreateDemoCompany()}
              data-testid="try-demo-company-btn"
            >
              <Sparkles size={16} aria-hidden="true" />
              <span>{t('onboarding.tryDemoBtn')}</span>
            </button>
            <button type="button" className="icon-btn is-primary" onClick={openWizard}>
              {t('routes.companies.createBtn')}
            </button>
          </div>
        )}
      </div>

      {demoNotice && (
        <div className="placeholder-banner" role="status" data-testid="demo-company-created-banner">
          {demoNotice}
        </div>
      )}

      {!onboardingHidden && (
        <section
          className="onboarding-card"
          aria-labelledby="onboarding-heading"
          data-testid="onboarding-guide-card"
          style={{
            border: '1px solid var(--border-strong)',
            background: 'var(--bg-surface-muted)',
            borderRadius: 'var(--radius-md)',
            padding: '14px 16px',
            marginBottom: 18,
          }}
        >
          <div className="toolbar-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookOpen size={18} aria-hidden="true" />
              <h2 id="onboarding-heading" style={{ margin: 0, fontSize: '1.05rem' }}>
                {t('onboarding.title')}
              </h2>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={handleSkipOnboarding}
              data-testid="onboarding-skip-btn"
            >
              {t('onboarding.skipBtn')}
            </button>
          </div>
          <p className="page-subtitle" style={{ marginBottom: 8 }}>
            {t('onboarding.subtitle')}
          </p>
          <ol style={{ margin: '0 0 12px 1.25rem', lineHeight: 1.65 }}>
            <li>{t('onboarding.step1')}</li>
            <li>{t('onboarding.step2')}</li>
            <li>{t('onboarding.step3')}</li>
          </ol>
          <div className="toolbar-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="icon-btn is-primary"
              disabled={seedingDemo}
              onClick={() => void handleCreateDemoCompany()}
              data-testid="onboarding-demo-btn"
            >
              <Sparkles size={16} aria-hidden="true" />
              <span>{t('onboarding.tryDemoBtn')}</span>
            </button>
            <button type="button" className="icon-btn" onClick={() => void navigate('/help')}>
              {t('onboarding.openHelpBtn')}
            </button>
          </div>
        </section>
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
              <span>{t(item.labelKey)}</span>
              <span className="kbd-badge">{item.path}</span>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="gateway-vouchers-heading" style={{ marginTop: 20 }}>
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
              <span>{t(v.labelKey)}</span>
              <kbd className="kbd-badge">{v.defaultKey}</kbd>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
