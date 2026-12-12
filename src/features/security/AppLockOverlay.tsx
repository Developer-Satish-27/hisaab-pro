import { useEffect, useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Fingerprint, Lock, Trash2 } from 'lucide-react';
import {
  getRemainingLockoutMs,
  unlockWithBiometrics,
  verifyAndUnlockApp,
  wipeAllLocalDataAndResetLock,
} from '../../security/appLock';
import { useCompany } from '../company/useCompany';
import { useAppLock } from './useAppLock';

export function AppLockOverlay() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { config, isLocked, markUnlocked, reloadConfig } = useAppLock();
  const { refreshCompanies } = useCompany();

  const [secret, setSecret] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [wipeConfirmText, setWipeConfirmText] = useState('');
  const [wiping, setWiping] = useState(false);

  useEffect(() => {
    if (!config || !isLocked) {
      setCooldownSec(0);
      return;
    }
    const tick = () => {
      const rem = getRemainingLockoutMs(config, Date.now());
      setCooldownSec(Math.ceil(rem / 1000));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [config, isLocked]);

  if (!isLocked || !config) return null;

  const handleUnlockSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = await verifyAndUnlockApp(secret);
    if (res.ok) {
      setSecret('');
      setForgotOpen(false);
      markUnlocked();
      return;
    }
    await reloadConfig();
    if (res.throttled) {
      const sec = Math.ceil(res.remainingLockoutMs / 1000);
      setCooldownSec(sec);
      setErrorMsg(t('security.lock.throttledError', { seconds: sec }));
    } else {
      setErrorMsg(t('security.lock.wrongSecretError', { attempts: res.failedAttempts }));
    }
  };

  const handleBiometricUnlock = async () => {
    setErrorMsg(null);
    try {
      const ok = await unlockWithBiometrics();
      if (ok) {
        setSecret('');
        markUnlocked();
      } else {
        setErrorMsg(t('security.lock.biometricFailed'));
      }
    } catch {
      setErrorMsg(t('security.lock.biometricFailed'));
    }
  };

  const handleWipeAndRestore = async () => {
    if (wipeConfirmText.trim().toUpperCase() !== 'WIPE') return;
    setWiping(true);
    try {
      await wipeAllLocalDataAndResetLock();
      await reloadConfig();
      await refreshCompanies();
      setSecret('');
      setForgotOpen(false);
      setWipeConfirmText('');
      markUnlocked();
      void navigate('/utilities/backup');
    } finally {
      setWiping(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-lock-title"
      data-testid="app-lock-screen"
      style={{ zIndex: 9999 }}
    >
      <div className="modal-card" style={{ maxWidth: 440 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={20} aria-hidden="true" />
            <h2 id="app-lock-title">{t('security.lock.screenTitle')}</h2>
          </div>
        </div>

        <p className="page-subtitle" style={{ marginBottom: 12 }}>
          {config.mode === 'pin'
            ? t('security.lock.enterPinHint')
            : t('security.lock.enterPasswordHint')}
        </p>

        {errorMsg && (
          <div className="error-banner" role="alert" data-testid="app-lock-error">
            {errorMsg}
          </div>
        )}

        <form onSubmit={(e) => void handleUnlockSubmit(e)} className="form-stack">
          <label className="form-field">
            <span>
              {config.mode === 'pin'
                ? t('security.lock.pinLabel')
                : t('security.lock.passwordLabel')}
            </span>
            <input
              type="password"
              inputMode={config.mode === 'pin' ? 'numeric' : 'text'}
              autoFocus
              required
              disabled={cooldownSec > 0}
              value={secret}
              onChange={(e) => {
                setSecret(e.target.value);
              }}
              data-testid="app-lock-unlock-input"
            />
          </label>

          <div className="toolbar-row" style={{ gap: 8 }}>
            <button
              type="submit"
              className="icon-btn is-primary"
              disabled={cooldownSec > 0}
              data-testid="app-lock-unlock-btn"
            >
              {cooldownSec > 0
                ? t('security.lock.waitSeconds', { seconds: cooldownSec })
                : t('security.lock.unlockBtn')}
            </button>

            {config.webAuthnCredentialIdB64 && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => void handleBiometricUnlock()}
                data-testid="app-lock-biometric-btn"
              >
                <Fingerprint size={16} aria-hidden="true" />
                <span>{t('security.lock.biometricUnlockBtn')}</span>
              </button>
            )}
          </div>
        </form>

        <div style={{ marginTop: 14, borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setForgotOpen((v) => !v);
            }}
            data-testid="app-lock-forgot-btn"
          >
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{t('security.lock.forgotBtn')}</span>
          </button>

          {forgotOpen && (
            <div
              className="warning-banner"
              style={{ marginTop: 10 }}
              data-testid="app-lock-wipe-box"
            >
              <p style={{ margin: '0 0 8px' }}>{t('security.lock.forgotWipeWarning')}</p>
              <label className="form-field" style={{ marginBottom: 8 }}>
                <span>{t('security.lock.typeWipeLabel')}</span>
                <input
                  type="text"
                  value={wipeConfirmText}
                  onChange={(e) => {
                    setWipeConfirmText(e.target.value);
                  }}
                  placeholder="WIPE"
                  data-testid="app-lock-wipe-input"
                />
              </label>
              <button
                type="button"
                className="icon-btn"
                disabled={wiping || wipeConfirmText.trim().toUpperCase() !== 'WIPE'}
                onClick={() => void handleWipeAndRestore()}
                data-testid="app-lock-wipe-confirm-btn"
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>{t('security.lock.wipeAndRestoreBtn')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
