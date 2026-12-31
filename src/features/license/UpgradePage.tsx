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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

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
        <Badge
          variant={isPremium ? 'default' : 'secondary'}
          className={`status-chip ${isPremium ? 'is-accent' : ''}`}
          data-testid="upgrade-plan-status-chip"
        >
          {isPremium ? t('license.planLifetimeBadge') : t('license.planFreeBadge')}
        </Badge>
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
        <Card className="border-border">
          <CardHeader className="pb-2">
            <div className="toolbar-row">
              <div>
                <CardTitle className="text-base font-bold">{t('license.usageTitle')}</CardTitle>
                <CardDescription>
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
                </CardDescription>
              </div>
              <strong data-testid="upgrade-usage-meter">
                {isPremium
                  ? `${String(usedLedgers)} / ∞`
                  : `${String(usedLedgers)} / ${String(FREE_LEDGER_LIMIT)}`}
              </strong>
            </div>
          </CardHeader>
          <CardContent>
            <div
              className="h-2.5 overflow-hidden rounded-full bg-border"
              aria-label={t('license.usageTitle')}
            >
              <div
                style={{
                  width: `${String(usagePct)}%`,
                  height: '100%',
                  background: isPremium
                    ? 'var(--accent-primary)'
                    : usedLedgers >= FREE_LEDGER_LIMIT
                      ? '#dc2626'
                      : 'var(--accent-primary)',
                }}
              />
            </div>

            <p className="muted-text mt-2">
              <ShieldCheck size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              {t('license.neverLockedGuarantee')}
            </p>
          </CardContent>
        </Card>

        {/* 2. Activated Certificate OR Activate Form */}
        {isPremium && entitlement ? (
          <Card className="border-primary/40" data-testid="license-active-card">
            <CardHeader className="pb-2">
              <div className="toolbar-row">
                <div className="flex items-center gap-2">
                  <Award size={20} className="text-primary" aria-hidden="true" />
                  <CardTitle className="text-base font-bold">
                    {t('license.activeCertificateTitle')}
                  </CardTitle>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-[44px] px-3"
                  onClick={() => void handleDeactivate()}
                  data-testid="deactivate-license-btn"
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>{t('license.deactivateBtn')}</span>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="opening-summary-banner is-balanced">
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
            </CardContent>
          </Card>
        ) : (
          <Card className="border-border">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <KeyRound size={18} className="text-primary" aria-hidden="true" />
                <CardTitle className="text-base font-bold">
                  {t('license.activateHeading')}
                </CardTitle>
              </div>
              <CardDescription>{t('license.activateDesc')}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleActivate(e)} className="form-stack">
                <label className="form-field">
                  <span>{t('license.keyInputLabel')}</span>
                  <textarea
                    rows={3}
                    value={keyInput}
                    onChange={(e) => {
                      setKeyInput(e.target.value);
                    }}
                    placeholder="HP1-XXXXX-XXXXX-XXXXX-..."
                    className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm"
                    data-testid="license-key-input"
                  />
                </label>

                <div className="toolbar-actions">
                  <Button
                    type="submit"
                    variant="default"
                    className="min-h-[44px] px-4"
                    disabled={activating}
                    data-testid="activate-license-btn"
                  >
                    <LockOpen size={16} aria-hidden="true" />
                    <span>{t('license.activateBtn')}</span>
                  </Button>
                  <Link to="/parties" className="icon-btn">
                    {t('nav.allParties')}
                  </Link>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {/* 3. Benefits & Config-Driven Purchase Options */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold">
              {t('license.benefitsTitle')} — {formatINR(LIFETIME_PURCHASE_CONFIG.priceInr * 100)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="m-0 mb-3 list-none space-y-1.5 pl-0 text-sm leading-relaxed">
              <li>
                <CheckCircle2 size={14} className="mr-1.5 inline text-primary" aria-hidden="true" />
                {t('license.benefitUnlimited')}
              </li>
              <li>
                <CheckCircle2 size={14} className="mr-1.5 inline text-primary" aria-hidden="true" />
                {t('license.benefitOffline')}
              </li>
              <li>
                <CheckCircle2 size={14} className="mr-1.5 inline text-primary" aria-hidden="true" />
                {t('license.benefitNoDeviceLock')}
              </li>
              <li>
                <CheckCircle2 size={14} className="mr-1.5 inline text-primary" aria-hidden="true" />
                {t('license.benefitDataSafe')}
              </li>
            </ul>

            <h3 className="mb-1 text-base font-semibold">{t('license.howToBuyTitle')}</h3>
            <p className="page-subtitle mb-3">
              {t('license.howToBuyDesc', { upi: LIFETIME_PURCHASE_CONFIG.upiId })}
            </p>

            <div className="toolbar-actions">
              <a
                href={buildUpiPaymentLink()}
                className="icon-btn is-primary"
                data-testid="purchase-upi-link"
              >
                <span>{t('license.payUpiBtn', { upi: LIFETIME_PURCHASE_CONFIG.upiId })}</span>
              </a>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3"
                onClick={() => void handleCopyUpi()}
              >
                <Copy size={15} aria-hidden="true" />
                <span>{upiCopied ? t('license.upiCopied') : t('license.copyUpiBtn')}</span>
              </Button>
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
            <p className="muted-text mt-2">
              {t('license.supportEmailNote', { email: LIFETIME_PURCHASE_CONFIG.supportEmail })}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
