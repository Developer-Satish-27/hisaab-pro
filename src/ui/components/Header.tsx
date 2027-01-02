import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Lock, Moon, Sun, Wifi, WifiOff } from 'lucide-react';
import { useCompany } from '../../features/company/useCompany';
import { useAppLockOptional } from '../../features/security/useAppLock';
import { changeAppLanguage } from '../../i18n';
import { useTheme } from '../theme/useTheme';

export function Header() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { activeCompany, openWizard } = useCompany();
  const appLock = useAppLockOptional();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const currentLang = i18n.language === 'hi' ? 'hi' : 'en';

  return (
    <header className="app-header">
      <div className="header-left">
        <span className="mobile-brand-pill">{t('app.name')}</span>
        <span className="phase-badge">{t('app.phaseBadge')}</span>
        <button
          type="button"
          className="icon-btn company-pill-btn"
          onClick={() => {
            if (activeCompany) {
              void navigate('/companies');
            } else {
              openWizard();
            }
          }}
          aria-label={
            activeCompany
              ? t('header.activeCompany', { name: activeCompany.name })
              : t('header.noCompany')
          }
          data-testid="header-company-btn"
        >
          <Building2 size={16} aria-hidden="true" />
          <span className="company-pill-name">
            {activeCompany ? activeCompany.name : t('header.noCompany')}
          </span>
        </button>
        <span
          className={`network-pill ${isOnline ? 'is-online' : 'is-offline'}`}
          data-testid="network-status"
        >
          {isOnline ? (
            <Wifi size={14} aria-hidden="true" />
          ) : (
            <WifiOff size={14} aria-hidden="true" />
          )}
          <span>{isOnline ? t('app.onlineMode') : t('app.offlineMode')}</span>
        </span>
      </div>

      <div className="header-controls">
        <div
          className="lang-toggle-group"
          role="group"
          aria-label={t('header.languageLabel')}
          data-testid="header-lang-switcher"
        >
          <button
            type="button"
            className={`lang-toggle-btn${currentLang === 'en' ? ' is-selected' : ''}`}
            aria-pressed={currentLang === 'en'}
            onClick={() => void changeAppLanguage('en')}
            data-testid="lang-btn-en"
          >
            EN
          </button>
          <button
            type="button"
            className={`lang-toggle-btn${currentLang === 'hi' ? ' is-selected' : ''}`}
            aria-pressed={currentLang === 'hi'}
            onClick={() => void changeAppLanguage('hi')}
            data-testid="lang-btn-hi"
          >
            हिं
          </button>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          aria-label={theme === 'light' ? t('header.switchToDark') : t('header.switchToLight')}
          data-testid="header-theme-toggle"
        >
          {theme === 'light' ? (
            <Moon size={18} aria-hidden="true" />
          ) : (
            <Sun size={18} aria-hidden="true" />
          )}
        </button>

        {appLock?.config?.enabled && (
          <button
            type="button"
            className="icon-btn"
            onClick={appLock.lockNow}
            aria-label={t('security.lock.lockNowBtn')}
            data-testid="header-lock-btn"
          >
            <Lock size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
