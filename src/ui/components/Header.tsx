import { Suspense, lazy, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftRight,
  Award,
  Building2,
  Keyboard,
  Lock,
  LogOut,
  Moon,
  Sun,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCompany } from '../../features/company/useCompany';
import { useAuthOptional } from '../../features/auth/useAuth';
import { useAppModeOptional } from '../../features/mode/useAppMode';
import { useAppLockOptional } from '../../features/security/useAppLock';
import { useEntitlement } from '../../license/useEntitlement';
import { changeAppLanguage } from '../../i18n';
import { useTheme } from '../theme/useTheme';
import { useShortcuts } from '../shortcuts';

const LazyProfileModal = lazy(() =>
  import('../../features/auth/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);

export function Header() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { toggleHelp } = useShortcuts();
  const { activeCompany, openWizard } = useCompany();
  const auth = useAuthOptional();
  const appMode = useAppModeOptional();
  const appLock = useAppLockOptional();
  const { isPremium } = useEntitlement();
  const [profileOpen, setProfileOpen] = useState(false);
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
        <button
          type="button"
          className={`icon-btn${isPremium ? ' is-primary' : ''}`}
          onClick={() => void navigate('/upgrade')}
          data-testid="header-plan-badge"
        >
          <Award size={15} aria-hidden="true" />
          <span>{isPremium ? t('license.planLifetimeBadge') : t('license.planFreeBadge')}</span>
        </button>

        {appMode?.simpleModeEnabled && (
          <button
            type="button"
            className="icon-btn"
            onClick={appMode.openModeChooser}
            aria-label={t('modeChooser.changeModeBtn')}
            data-testid="header-change-mode-btn"
          >
            <ArrowLeftRight size={15} aria-hidden="true" />
            <span>{t('modeChooser.changeModeBtn')}</span>
          </button>
        )}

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

        <button
          type="button"
          className="icon-btn"
          onClick={toggleHelp}
          aria-label={t('header.shortcutsHelp')}
          data-testid="header-shortcuts-btn"
        >
          <Keyboard size={18} aria-hidden="true" />
          <span className="header-shortcuts-label">{t('header.shortcutsHelp')}</span>
        </button>

        {auth?.session && (
          <>
            <button
              type="button"
              className="icon-btn gap-1.5"
              onClick={() => {
                setProfileOpen(true);
              }}
              aria-label={t('auth.profileTitle')}
              data-testid="header-profile-btn"
            >
              {auth.session.avatarDataUrl ? (
                <img
                  src={auth.session.avatarDataUrl}
                  alt={auth.session.fullName}
                  className="size-5 rounded-full object-cover"
                />
              ) : (
                <User size={15} aria-hidden="true" />
              )}
              <span className="max-w-[96px] truncate text-xs font-semibold">
                {auth.session.fullName}
              </span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={auth.signOut}
              aria-label={t('auth.signOutBtn')}
              title={t('auth.signedInAs', { name: auth.session.fullName })}
              data-testid="header-signout-btn"
            >
              <LogOut size={16} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {profileOpen && (
        <Suspense fallback={null}>
          <LazyProfileModal
            onClose={() => {
              setProfileOpen(false);
            }}
          />
        </Suspense>
      )}
    </header>
  );
}
