import { useEffect, useState, type SubmitEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  LockOpen,
  MessageCircle,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatDisplayDate } from '../../core/dates';
import { DomainError } from '../../core/errors';
import { formatINR } from '../../core/money';
import { listLedgers } from '../../data/repositories';
import { activateLicenseKey, deactivateLicenseKey } from '../../license/licenseService';
import { countUserLedgers, FREE_LEDGER_LIMIT } from '../../license/limits';
import {
  buildUpiPaymentLink,
  buildWhatsAppPurchaseLink,
  LIFETIME_PURCHASE_CONFIG,
} from '../../license/purchaseConfig';
import { useEntitlement } from '../../license/useEntitlement';
import { useCompany } from '../company/useCompany';

export function UpgradePage() {
  const { t } = useTranslation();
  const { activeCompany } = useCompany();
  const { isPremium, entitlement } = useEntitlement();

  const [usedLedgers, setUsedLedgers] = useState(0);
  const [keyInput, setKeyInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [upiCopied, setUpiCopied] = useState(false);

  useEffect(() => {
    if (!activeCompany) {
      setUsedLedgers(0);
      return;
    }
    let active = true;
    void listLedgers(activeCompany.dbName).then((list) => {
      if (active) setUsedLedgers(countUserLedgers(list));
    });
    return () => {
      active = false;
    };
  }, [activeCompany]);

  const mapLicenseError = (err: unknown): string => {
    if (err instanceof DomainError && typeof err.details?.issueCode === 'string') {
      const code = err.details.issueCode;
      if (code === 'EMPTY_KEY') return t('license.errors.emptyKey');
      if (code === 'CHECKSUM_MISMATCH') return t('license.errors.checksumMismatch');
      if (code === 'INVALID_SIGNATURE') return t('license.errors.invalidSignature');
      if (code === 'UNSUPPORTED_VERSION') return t('license.errors.unsupportedVersion');
      if (code === 'INVALID_PAYLOAD') return t('license.errors.invalidPayload');
      return t('license.errors.invalidFormat');
    }
    return err instanceof Error ? err.message : t('license.errors.invalidFormat');
  };

  const handleActivate = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setActivating(true);
    try {
      const activated = await activateLicenseKey(keyInput);
      setKeyInput('');
      setStatusMsg(t('license.activatedSuccess', { name: activated.payload.issuedTo }));
    } catch (err) {
      setErrorMsg(mapLicenseError(err));
    } finally {
      setActivating(false);
    }
  };

  const handleDeactivate = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    await deactivateLicenseKey();
    setStatusMsg(t('license.deactivatedMsg'));
  };

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(LIFETIME_PURCHASE_CONFIG.upiId);
      setUpiCopied(true);
      window.setTimeout(() => {
        setUpiCopied(false);
      }, 2000);
    } catch {
      setUpiCopied(false);
    }
  };

  const usagePct = isPremium
    ? 100
    : Math.min(100, Math.round((usedLedgers / FREE_LEDGER_LIMIT) * 100));

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('license.pageTitle')}</h1>
          <p className="page-subtitle">{t('license.pageSubtitle')}</p>
        </div>
        <span
          className={`status-chip ${isPremium ? 'is-accent' : ''}`}
          data-testid="upgrade-plan-status-chip"
        >
          {isPremium ? t('license.planLifetimeBadge') : t('license.planFreeBadge')}
        </span>
      </div>

      {statusMsg && (
        <div className="placeholder-banner" role="status" data-testid="license-status-banner">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="error-banner" role="alert" data-testid="license-error-banner">
          {errorMsg}
        </div>
      )}

      <div className="settings-stack" style={{ marginTop: 12 }}>
        {/* 1. Usage Meter */}
        <section
          className="settings-row"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div className="toolbar-row" style={{ justifyContent: 'space-between' }}>
            <div>
              <h2>{t('license.usageTitle')}</h2>
              <p className="page-subtitle">
                {activeCompany
                  ? isPremium
                    ? t('license.usageUnlimitedCompany', {
                        company: activeCompany.name,
                        used: usedLedgers,
                      })
                    : t('license.usageFreeCompany', {
                        company: activeCompany.name,
                        used: usedLedgers,
                        limit: FREE_LEDGER_LIMIT,
                      })
                  : t('license.usageNoCompany')}
              </p>
            </div>
            <strong data-testid="upgrade-usage-meter">
              {isPremium
                ? `${String(usedLedgers)} / ∞`
                : `${String(usedLedgers)} / ${String(FREE_LEDGER_LIMIT)}`}
            </strong>
          </div>

          <div
            style={{
              height: 10,
              borderRadius: 999,
              background: 'var(--border-subtle)',
              overflow: 'hidden',
              marginTop: 10,
            }}
            aria-label={t('license.usageTitle')}
          >
            <div
              style={{
                width: `${String(usagePct)}%`,
                height: '100%',
                background: isPremium
                  ? 'var(--accent)'
                  : usedLedgers >= FREE_LEDGER_LIMIT
                    ? 'var(--danger)'
                    : 'var(--accent)',
              }}
            />
          </div>

          <p className="muted-text" style={{ marginTop: 8 }}>
            <ShieldCheck size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            {t('license.neverLockedGuarantee')}
          </p>
        </section>

        {/* 2. Activated Certificate OR Activate Form */}
        {isPremium && entitlement ? (
          <section
            className="settings-row"
            style={{ flexDirection: 'column', alignItems: 'stretch' }}
            data-testid="license-active-card"
          >
            <div className="toolbar-row" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Award size={20} aria-hidden="true" />
                <h2>{t('license.activeCertificateTitle')}</h2>
              </div>
              <button
                type="button"
                className="icon-btn is-danger"
                onClick={() => void handleDeactivate()}
                data-testid="deactivate-license-btn"
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>{t('license.deactivateBtn')}</span>
              </button>
            </div>

            <div className="opening-summary-banner is-balanced" style={{ marginTop: 10 }}>
              <div className="opening-summary-row">
                <span>
                  {t('license.issuedToLabel')}:{' '}
                  <strong data-testid="license-issued-to">{entitlement.payload.issuedTo}</strong>
                </span>
                <span>
                  {t('license.licenseIdLabel')}: <strong>{entitlement.payload.licenseId}</strong>
                </span>
                <span>
                  {t('license.planLabel')}: <strong>{t('license.planLifetimeBadge')}</strong>
                </span>
                <span>
                  {t('license.issuedAtLabel')}:{' '}
                  <strong>{formatDisplayDate(entitlement.payload.issuedAt.slice(0, 10))}</strong>
                </span>
              </div>
            </div>
          </section>
        ) : (
          <section
            className="settings-row"
            style={{ flexDirection: 'column', alignItems: 'stretch' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <KeyRound size={18} aria-hidden="true" />
              <h2>{t('license.activateHeading')}</h2>
            </div>
            <p className="page-subtitle">{t('license.activateDesc')}</p>

            <form
              onSubmit={(e) => void handleActivate(e)}
              className="form-stack"
              style={{ marginTop: 10 }}
            >
              <label className="form-field">
                <span>{t('license.keyInputLabel')}</span>
                <textarea
                  rows={3}
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value);
                  }}
                  placeholder="HP1-XXXXX-XXXXX-XXXXX-..."
                  style={{ fontFamily: 'monospace' }}
                  data-testid="license-key-input"
                />
              </label>

              <div className="toolbar-row" style={{ gap: 8 }}>
                <button
                  type="submit"
                  className="icon-btn is-primary"
                  disabled={activating}
                  data-testid="activate-license-btn"
                >
                  <LockOpen size={16} aria-hidden="true" />
                  <span>{t('license.activateBtn')}</span>
                </button>
                <Link to="/masters" className="icon-btn">
                  {t('nav.masters')}
                </Link>
              </div>
            </form>
          </section>
        )}

        {/* 3. Benefits & Config-Driven Purchase Options */}
        <section
          className="settings-row"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <h2>
            {t('license.benefitsTitle')} — {formatINR(LIFETIME_PURCHASE_CONFIG.priceInr * 100)}
          </h2>
          <ul style={{ margin: '8px 0 14px 1.25rem', lineHeight: 1.7 }}>
            <li>
              <CheckCircle2 size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              {t('license.benefitUnlimited')}
            </li>
            <li>
              <CheckCircle2 size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              {t('license.benefitOffline')}
            </li>
            <li>
              <CheckCircle2 size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              {t('license.benefitNoDeviceLock')}
            </li>
            <li>
              <CheckCircle2 size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              {t('license.benefitDataSafe')}
            </li>
          </ul>

          <h3 style={{ fontSize: '1rem', marginBottom: 6 }}>{t('license.howToBuyTitle')}</h3>
          <p className="page-subtitle" style={{ marginBottom: 10 }}>
            {t('license.howToBuyDesc', { upi: LIFETIME_PURCHASE_CONFIG.upiId })}
          </p>

          <div className="toolbar-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <a
              href={buildUpiPaymentLink()}
              className="icon-btn is-primary"
              data-testid="purchase-upi-link"
            >
              <span>{t('license.payUpiBtn', { upi: LIFETIME_PURCHASE_CONFIG.upiId })}</span>
            </a>
            <button type="button" className="icon-btn" onClick={() => void handleCopyUpi()}>
              <Copy size={15} aria-hidden="true" />
              <span>{upiCopied ? t('license.upiCopied') : t('license.copyUpiBtn')}</span>
            </button>
            <a
              href={buildWhatsAppPurchaseLink()}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn"
              data-testid="purchase-whatsapp-link"
            >
              <MessageCircle size={15} aria-hidden="true" />
              <span>{t('license.whatsappBtn')}</span>
            </a>
            <a
              href={LIFETIME_PURCHASE_CONFIG.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn"
              data-testid="purchase-website-link"
            >
              <ExternalLink size={15} aria-hidden="true" />
              <span>{t('license.websiteBtn')}</span>
            </a>
          </div>
          <p className="muted-text" style={{ marginTop: 8 }}>
            {t('license.supportEmailNote', { email: LIFETIME_PURCHASE_CONFIG.supportEmail })}
          </p>
        </section>
      </div>
    </div>
  );
}
