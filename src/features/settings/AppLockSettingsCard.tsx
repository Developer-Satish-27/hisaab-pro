import { useEffect, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Fingerprint, Lock, ShieldAlert, Unlock } from 'lucide-react';
import {
  disableAppLock,
  enableOrUpdateAppLock,
  enrollBiometricAppLock,
  isBiometricSupported,
  removeBiometricEnrollment,
  updateAppLockTimeout,
  type AppLockMode,
} from '../../security/appLock';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useAppLock } from '../security/useAppLock';

export function AppLockSettingsCard() {
  const { t } = useTranslation();
  const formatError = useDomainErrorMessage();
  const { config, lockNow, reloadConfig } = useAppLock();

  const [mode, setMode] = useState<AppLockMode>(() => config?.mode ?? 'pin');
  const [secretInput, setSecretInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(
    () => config?.autoLockMinutes ?? 5
  );
  const [bioAvailable, setBioAvailable] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void isBiometricSupported().then(setBioAvailable);
  }, []);

  useEffect(() => {
    if (config) {
      setMode(config.mode);
      setAutoLockMinutes(config.autoLockMinutes);
    }
  }, [config]);

  const handleSaveLock = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    if (secretInput !== confirmInput) {
      setErrorMsg(t('security.lock.mismatchError'));
      return;
    }
    setSaving(true);
    try {
      await enableOrUpdateAppLock({
        mode,
        secret: secretInput,
        autoLockMinutes,
        keepWebAuthnCredentialIdB64: config?.webAuthnCredentialIdB64,
      });
      await reloadConfig();
      setSecretInput('');
      setConfirmInput('');
      setNotice(t('security.lock.savedMsg'));
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTimeoutChange = async (minutes: number) => {
    setAutoLockMinutes(minutes);
    if (config?.enabled) {
      await updateAppLockTimeout(minutes);
      await reloadConfig();
      setNotice(t('security.lock.timeoutUpdated'));
    }
  };

  const handleDisableLock = async () => {
    setNotice(null);
    setErrorMsg(null);
    await disableAppLock();
    await reloadConfig();
    setNotice(t('security.lock.disabledMsg'));
  };

  const handleEnrollBiometric = async () => {
    setNotice(null);
    setErrorMsg(null);
    try {
      await enrollBiometricAppLock();
      await reloadConfig();
      setNotice(t('security.lock.biometricEnrolled'));
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleRemoveBiometric = async () => {
    setNotice(null);
    await removeBiometricEnrollment();
    await reloadConfig();
    setNotice(t('security.lock.biometricRemoved'));
  };

  return (
    <section
      className="settings-row"
      style={{ flexDirection: 'column', alignItems: 'stretch' }}
      data-testid="applock-settings-section"
    >
      <div className="toolbar-row" style={{ justifyContent: 'space-between' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={18} aria-hidden="true" />
            <h2>{t('security.lock.settingsTitle')}</h2>
          </div>
          <p className="page-subtitle">{t('security.lock.settingsDesc')}</p>
        </div>
        <span className={`status-chip ${config?.enabled ? 'is-accent' : ''}`}>
          {config?.enabled ? t('security.lock.statusEnabled') : t('security.lock.statusDisabled')}
        </span>
      </div>

      <div className="warning-banner" style={{ marginTop: 8 }}>
        <ShieldAlert size={15} aria-hidden="true" />
        <span>{t('security.lock.atRestDesignNotice')}</span>
      </div>

      {notice && (
        <div className="placeholder-banner" role="status" style={{ marginTop: 8 }}>
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="error-banner" role="alert" style={{ marginTop: 8 }}>
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={(e) => void handleSaveLock(e)}
        className="form-stack"
        style={{ marginTop: 12 }}
      >
        <div className="form-grid">
          <label className="form-field">
            <span>{t('security.lock.modeLabel')}</span>
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as AppLockMode);
              }}
              data-testid="applock-mode-select"
            >
              <option value="pin">{t('security.lock.modePin')}</option>
              <option value="password">{t('security.lock.modePassword')}</option>
            </select>
          </label>

          <label className="form-field">
            <span>
              {mode === 'pin' ? t('security.lock.pinLabel') : t('security.lock.passwordLabel')}
            </span>
            <input
              type="password"
              inputMode={mode === 'pin' ? 'numeric' : 'text'}
              required
              value={secretInput}
              onChange={(e) => {
                setSecretInput(e.target.value);
              }}
              placeholder={
                mode === 'pin'
                  ? t('security.lock.pinPlaceholder')
                  : t('security.lock.passwordPlaceholder')
              }
              data-testid="applock-secret-input"
            />
          </label>

          <label className="form-field">
            <span>{t('security.lock.confirmLabel')}</span>
            <input
              type="password"
              inputMode={mode === 'pin' ? 'numeric' : 'text'}
              required
              value={confirmInput}
              onChange={(e) => {
                setConfirmInput(e.target.value);
              }}
              data-testid="applock-confirm-input"
            />
          </label>

          <label className="form-field">
            <span>{t('security.lock.autoLockTimeoutLabel')}</span>
            <select
              value={String(autoLockMinutes)}
              onChange={(e) => {
                void handleTimeoutChange(Number(e.target.value));
              }}
              data-testid="applock-timeout-select"
            >
              <option value="1">{t('security.lock.min1')}</option>
              <option value="5">{t('security.lock.min5')}</option>
              <option value="15">{t('security.lock.min15')}</option>
              <option value="30">{t('security.lock.min30')}</option>
              <option value="0">{t('security.lock.never')}</option>
            </select>
          </label>
        </div>

        <div className="toolbar-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button
            type="submit"
            className="icon-btn is-primary"
            disabled={saving}
            data-testid="applock-enable-btn"
          >
            <Lock size={15} aria-hidden="true" />
            <span>
              {config?.enabled ? t('security.lock.updateBtn') : t('security.lock.enableBtn')}
            </span>
          </button>

          {config?.enabled && (
            <>
              <button
                type="button"
                className="icon-btn"
                onClick={lockNow}
                data-testid="applock-lock-now-btn"
              >
                <Lock size={15} aria-hidden="true" />
                <span>{t('security.lock.lockNowBtn')}</span>
              </button>

              {bioAvailable &&
                (config.webAuthnCredentialIdB64 ? (
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void handleRemoveBiometric()}
                  >
                    <Fingerprint size={15} aria-hidden="true" />
                    <span>{t('security.lock.removeBiometricBtn')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void handleEnrollBiometric()}
                  >
                    <Fingerprint size={15} aria-hidden="true" />
                    <span>{t('security.lock.enrollBiometricBtn')}</span>
                  </button>
                ))}

              <button
                type="button"
                className="icon-btn"
                onClick={() => void handleDisableLock()}
                data-testid="applock-disable-btn"
              >
                <Unlock size={15} aria-hidden="true" />
                <span>{t('security.lock.disableBtn')}</span>
              </button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}
