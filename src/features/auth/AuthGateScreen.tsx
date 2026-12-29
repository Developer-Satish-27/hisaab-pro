import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpenCheck,
  Building2,
  Eye,
  EyeOff,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { changeAppLanguage } from '../../i18n';
import { useTheme } from '../../ui/theme/useTheme';
import { Badge } from '@/components/ui/badge';
import { useAuth } from './useAuth';
import './authGate.css';

function mapAuthErrorKey(code: string): string {
  switch (code) {
    case 'AUTH_NAME_REQUIRED':
      return 'auth.errors.nameRequired';
    case 'AUTH_USERNAME_REQUIRED':
      return 'auth.errors.usernameRequired';
    case 'AUTH_USERNAME_TOO_SHORT':
      return 'auth.errors.usernameTooShort';
    case 'AUTH_PASSWORD_REQUIRED':
      return 'auth.errors.passwordRequired';
    case 'AUTH_PASSWORD_TOO_SHORT':
      return 'auth.errors.passwordTooShort';
    case 'AUTH_ACCOUNT_EXISTS':
      return 'auth.errors.accountExists';
    default:
      return 'auth.errors.invalidCredentials';
  }
}

function AnimatedBahiBookShowcase() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div
        className="bahi-book-stage mx-auto flex flex-col items-center justify-center py-2"
        data-testid="auth-animated-book"
      >
        <div className="bahi-book-orbit" aria-hidden="true">
          <div className="bahi-book-3d">
            <div className="bahi-face bahi-front">
              <div className="bahi-spine-strip" />
              <div className="bahi-front-inner">
                <Badge
                  variant="outline"
                  className="font-handwriting border-amber-300/60 bg-amber-400/15 px-2 py-0.5 text-[0.68rem] text-amber-100"
                >
                  <BookOpenCheck className="mr-1 size-3" aria-hidden="true" />
                  {t('routes.gateway.heroKicker')}
                </Badge>
                <div className="bahi-gold-plaquette">
                  <div className="bahi-plaquette-title">{t('routes.gateway.heroCardTitle')}</div>
                  <div className="bahi-plaquette-sub">₹ • GST • 28 Groups</div>
                </div>
                <div className="bahi-medallion">₹</div>
              </div>
              <div className="bahi-ribbon" />
            </div>

            <div className="bahi-face bahi-back">
              <div className="bahi-back-inner">
                <ShieldCheck className="size-7 text-amber-300" aria-hidden="true" />
                <span className="mt-1 text-center text-[0.72rem] font-semibold text-emerald-50">
                  {t('routes.gateway.heroCardSubtitle')}
                </span>
              </div>
            </div>

            <div className="bahi-face bahi-spine">
              <span className="bahi-spine-rib" />
              <span className="bahi-spine-rib" />
              <span className="bahi-spine-rib" />
              <span className="bahi-spine-rib" />
            </div>

            <div className="bahi-face bahi-pages" />
          </div>
        </div>
        <div className="bahi-floor-shadow" aria-hidden="true" />
      </div>

      <p className="mt-1 text-sm font-bold tracking-wide text-emerald-50">{t('app.name')}</p>
      <p className="mt-0.5 max-w-[240px] text-xs leading-relaxed text-emerald-100/85">
        {t('auth.bookSubtitle')}
      </p>
    </div>
  );
}

export function AuthGateScreen() {
  const { t, i18n } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const { signIn, signUp } = useAuth();

  const [isSignUp, setIsSignUp] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [signupFullName, setSignupFullName] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const currentLang = i18n.language === 'hi' ? 'hi' : 'en';

  const switchTo = (mode: 'login' | 'signup') => {
    setErrorKey(null);
    setIsSignUp(mode === 'signup');
  };

  const handleLoginSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorKey(null);
    try {
      await signIn({ username: loginUsername, password: loginPassword });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setErrorKey(mapAuthErrorKey(code));
    } finally {
      setBusy(false);
    }
  };

  const handleSignUpSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorKey(null);
    try {
      await signUp({
        fullName: signupFullName,
        username: signupUsername,
        password: signupPassword,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setErrorKey(mapAuthErrorKey(code));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-gate-shell paper-ledger-bg" data-testid="auth-gate-screen">
      {/* Compact top controls matching HisaabPro header style */}
      <header className="mb-4 flex w-full max-w-[880px] flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card/90 px-4 py-2.5 shadow-xs backdrop-blur-xs">
        <div className="flex items-center gap-2">
          <span className="text-base font-bold text-primary">{t('app.name')}</span>
          <Badge variant="secondary" className="text-[0.7rem]">
            {t('app.phaseBadge')}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="lang-toggle-group"
            role="group"
            aria-label={t('header.languageLabel')}
            data-testid="auth-lang-switcher"
          >
            <button
              type="button"
              className={`lang-toggle-btn${currentLang === 'hi' ? ' is-selected' : ''}`}
              aria-pressed={currentLang === 'hi'}
              onClick={() => void changeAppLanguage('hi')}
              data-testid="auth-lang-hi"
            >
              हिन्दी
            </button>
            <button
              type="button"
              className={`lang-toggle-btn${currentLang === 'en' ? ' is-selected' : ''}`}
              aria-pressed={currentLang === 'en'}
              onClick={() => void changeAppLanguage('en')}
              data-testid="auth-lang-en"
            >
              EN
            </button>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? t('header.switchToDark') : t('header.switchToLight')}
            data-testid="auth-theme-toggle"
          >
            {theme === 'light' ? (
              <Moon size={18} aria-hidden="true" />
            ) : (
              <Sun size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Split Card with Animated Diagonal Book Wedge */}
      <main
        className={`auth-split-card${isSignUp ? ' is-signup' : ''}`}
        data-testid="auth-split-card"
        data-auth-view={isSignUp ? 'signup' : 'login'}
      >
        {/* Desktop Sliding Diagonal Showcase Panel with Animated Starting Book (hidden on mobile) */}
        <aside
          className="auth-showcase-wedge auth-book-panel-bg hidden md:flex"
          data-testid="auth-book-panel"
          aria-hidden="false"
        >
          <AnimatedBahiBookShowcase />
        </aside>

        <div className="auth-forms-track" data-testid="auth-forms-track">
          {/* Login Form (Left panel on Desktop / Front Cover of Book on Mobile) */}
          <section
            className="auth-form-panel is-login-panel"
            aria-hidden={isSignUp}
            data-testid="auth-login-panel"
          >
            <span className="auth-mobile-book-spine md:hidden" aria-hidden="true" />
            <span className="auth-mobile-book-ribbon md:hidden" aria-hidden="true" />

            <div className="mb-6">
              <h1 className="auth-panel-title text-2xl font-bold tracking-tight">
                {t('auth.loginHeading')}
              </h1>
              <div className="auth-panel-bar mt-1.5 h-1 w-12 rounded-full" aria-hidden="true" />
            </div>

            {errorKey && !isSignUp && (
              <div
                role="alert"
                className="auth-error-alert mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                data-testid="auth-error-alert"
              >
                {t(errorKey)}
              </div>
            )}

            <form
              onSubmit={(e) => void handleLoginSubmit(e)}
              className="space-y-4"
              data-testid="auth-login-form"
            >
              <div className="auth-line-field">
                <label htmlFor="auth-login-username" className="auth-line-label">
                  {t('auth.usernameLabel')}
                </label>
                <div className="auth-line-input-wrap">
                  <input
                    id="auth-login-username"
                    type="text"
                    autoComplete="username"
                    value={loginUsername}
                    onChange={(e) => {
                      setLoginUsername(e.target.value);
                    }}
                    disabled={isSignUp}
                    tabIndex={isSignUp ? -1 : 0}
                    className="auth-line-input"
                    data-testid="auth-login-username"
                  />
                  <User
                    className="auth-line-icon pointer-events-none absolute right-2 size-4"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="auth-line-field">
                <label htmlFor="auth-login-password" className="auth-line-label">
                  {t('auth.passwordLabel')}
                </label>
                <div className="auth-line-input-wrap">
                  <input
                    id="auth-login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                    }}
                    disabled={isSignUp}
                    tabIndex={isSignUp ? -1 : 0}
                    className="auth-line-input pr-16"
                    data-testid="auth-login-password"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowLoginPassword((prev) => !prev);
                    }}
                    disabled={isSignUp}
                    tabIndex={isSignUp ? -1 : 0}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="auth-line-icon absolute right-8 flex min-h-[36px] min-w-[36px] items-center justify-center"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                  <Lock
                    className="auth-line-icon pointer-events-none absolute right-2 size-4"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={busy || isSignUp}
                  tabIndex={isSignUp ? -1 : 0}
                  className="auth-cta-pill cursor-pointer"
                  data-testid="auth-login-submit"
                >
                  {busy && !isSignUp ? t('auth.loggingIn') : t('auth.loginBtn')}
                </button>
              </div>
            </form>

            <p className="auth-switch-row mt-5 text-center text-xs">
              {t('auth.noAccountPrompt')}{' '}
              <button
                type="button"
                disabled={isSignUp}
                tabIndex={isSignUp ? -1 : 0}
                onClick={() => {
                  switchTo('signup');
                }}
                className="auth-switch-btn min-h-[36px] cursor-pointer px-1.5 font-bold underline-offset-4 hover:underline"
                data-testid="auth-switch-to-signup"
              >
                {t('auth.switchToSignUp')}
              </button>
            </p>
          </section>

          {/* Sign Up Form (Right panel on Desktop / Back Cover of Book on Mobile) */}
          <section
            className="auth-form-panel is-signup-panel"
            aria-hidden={!isSignUp}
            data-testid="auth-signup-panel"
          >
            <span className="auth-mobile-book-spine md:hidden" aria-hidden="true" />
            <span className="auth-mobile-book-ribbon md:hidden" aria-hidden="true" />

            <div className="mb-5">
              <h1 className="auth-panel-title text-2xl font-bold tracking-tight">
                {t('auth.signupHeading')}
              </h1>
              <div className="auth-panel-bar mt-1.5 h-1 w-12 rounded-full" aria-hidden="true" />
            </div>

            {errorKey && isSignUp && (
              <div
                role="alert"
                className="auth-error-alert mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                data-testid="auth-error-alert"
              >
                {t(errorKey)}
              </div>
            )}

            <form
              onSubmit={(e) => void handleSignUpSubmit(e)}
              className="space-y-3.5"
              data-testid="auth-signup-form"
            >
              <div className="auth-line-field">
                <label htmlFor="auth-signup-fullname" className="auth-line-label">
                  {t('auth.fullNameLabel')}
                </label>
                <div className="auth-line-input-wrap">
                  <input
                    id="auth-signup-fullname"
                    type="text"
                    autoComplete="name"
                    value={signupFullName}
                    onChange={(e) => {
                      setSignupFullName(e.target.value);
                    }}
                    disabled={!isSignUp}
                    tabIndex={!isSignUp ? -1 : 0}
                    className="auth-line-input"
                    data-testid="auth-signup-fullname"
                  />
                  <Building2
                    className="auth-line-icon pointer-events-none absolute right-2 size-4"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="auth-line-field">
                <label htmlFor="auth-signup-username" className="auth-line-label">
                  {t('auth.usernameLabel')}
                </label>
                <div className="auth-line-input-wrap">
                  <input
                    id="auth-signup-username"
                    type="text"
                    autoComplete="username"
                    value={signupUsername}
                    onChange={(e) => {
                      setSignupUsername(e.target.value);
                    }}
                    disabled={!isSignUp}
                    tabIndex={!isSignUp ? -1 : 0}
                    className="auth-line-input"
                    data-testid="auth-signup-username"
                  />
                  <User
                    className="auth-line-icon pointer-events-none absolute right-2 size-4"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="auth-line-field">
                <label htmlFor="auth-signup-password" className="auth-line-label">
                  {t('auth.passwordLabel')}
                </label>
                <div className="auth-line-input-wrap">
                  <input
                    id="auth-signup-password"
                    type={showSignupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={signupPassword}
                    onChange={(e) => {
                      setSignupPassword(e.target.value);
                    }}
                    disabled={!isSignUp}
                    tabIndex={!isSignUp ? -1 : 0}
                    className="auth-line-input pr-16"
                    data-testid="auth-signup-password"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowSignupPassword((prev) => !prev);
                    }}
                    disabled={!isSignUp}
                    tabIndex={!isSignUp ? -1 : 0}
                    aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                    className="auth-line-icon absolute right-8 flex min-h-[36px] min-w-[36px] items-center justify-center"
                  >
                    {showSignupPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                  <Lock
                    className="auth-line-icon pointer-events-none absolute right-2 size-4"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={busy || !isSignUp}
                  tabIndex={!isSignUp ? -1 : 0}
                  className="auth-cta-pill cursor-pointer"
                  data-testid="auth-signup-submit"
                >
                  {busy && isSignUp ? t('auth.signingUp') : t('auth.signupBtn')}
                </button>
              </div>
            </form>

            <p className="auth-switch-row mt-4 text-center text-xs">
              {t('auth.haveAccountPrompt')}{' '}
              <button
                type="button"
                disabled={!isSignUp}
                tabIndex={!isSignUp ? -1 : 0}
                onClick={() => {
                  switchTo('login');
                }}
                className="auth-switch-btn min-h-[36px] cursor-pointer px-1.5 font-bold underline-offset-4 hover:underline"
                data-testid="auth-switch-to-login"
              >
                {t('auth.switchToLogin')}
              </button>
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
