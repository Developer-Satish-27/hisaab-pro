import { Suspense, lazy, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, LogOut, User } from 'lucide-react';
import { isBankGroup } from '../../accounting/balances';
import type {
  GstRegistrationType,
  GstRoundingPolicy,
  LedgerRecord,
  StockValuationMethod,
} from '../../accounting/types';
import { INDIAN_STATES } from '../../core/validation';
import { changeAppLanguage } from '../../i18n';
import type { AppFontSize, AppLanguage } from '../../data/preferences';
import {
  createStandardTaxLedgers,
  getAgeingBuckets,
  getCompanyTaxSettings,
  getLockDate,
  getStockValuationMethod,
  listGroups,
  listLedgers,
  saveCompanyTaxSettings,
  setAgeingBuckets,
  setLockDate,
  setStockValuationMethod,
  updateCompanyFeatures,
  updateCompanyGstProfile,
} from '../../data/repositories';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useTheme } from '../../ui/theme/useTheme';
import { useAuthOptional } from '../auth/useAuth';
import { useCompany } from '../company/useCompany';
import { useAppMode } from '../mode/useAppMode';
import { AppLockSettingsCard } from './AppLockSettingsCard';
import { YearEndSection } from './YearEndSection';
import { Button } from '@/components/ui/button';

const LazyProfileModal = lazy(() =>
  import('../auth/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);

const FONT_SIZES: readonly { value: AppFontSize; labelKey: string }[] = [
  { value: 'small', labelKey: 'routes.settings.fontSmall' },
  { value: 'medium', labelKey: 'routes.settings.fontMedium' },
  { value: 'large', labelKey: 'routes.settings.fontLarge' },
];

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const formatError = useDomainErrorMessage();
  const { theme, setTheme, fontSize, setFontSize } = useTheme();
  const auth = useAuthOptional();
  const { activeCompany, refreshCompanies } = useCompany();
  const { openModeChooser, simpleModeEnabled } = useAppMode();
  const [profileOpen, setProfileOpen] = useState(false);

  const [lockDateInput, setLockDateInput] = useState('');
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const [ageingInput, setAgeingInput] = useState('30, 60, 90');
  const [ageingNotice, setAgeingNotice] = useState<string | null>(null);
  const [valuationMethod, setValuationMethodState] =
    useState<StockValuationMethod>('weighted_average');
  const [inventoryNotice, setInventoryNotice] = useState<string | null>(null);
  const [gstStateInput, setGstStateInput] = useState('Maharashtra');
  const [gstinInput, setGstinInput] = useState('');
  const [gstRegType, setGstRegType] = useState<GstRegistrationType>('Regular');
  const [roundingPolicy, setRoundingPolicy] = useState<GstRoundingPolicy>('invoice');
  const [defaultRatePct, setDefaultRatePct] = useState('18');
  const [bankLedgers, setBankLedgers] = useState<LedgerRecord[]>([]);
  const [defaultBankId, setDefaultBankId] = useState('');
  const [taxNotice, setTaxNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!activeCompany) {
      setLockDateInput('');
      setAgeingInput('30, 60, 90');
      setValuationMethodState('weighted_average');
      setBankLedgers([]);
      return;
    }
    setGstStateInput(activeCompany.state);
    setGstinInput(activeCompany.gstin ?? '');
    setGstRegType(activeCompany.gstRegistrationType ?? 'Regular');
    void Promise.all([
      getLockDate(activeCompany.dbName),
      getAgeingBuckets(activeCompany.dbName),
      getStockValuationMethod(activeCompany.dbName),
      getCompanyTaxSettings(activeCompany.dbName),
      listLedgers(activeCompany.dbName),
      listGroups(activeCompany.dbName),
    ]).then(([lockVal, buckets, method, taxCfg, lList, gList]) => {
      setLockDateInput(lockVal ?? '');
      setAgeingInput(buckets.join(', '));
      setValuationMethodState(method);
      setRoundingPolicy(taxCfg.roundingPolicy);
      setDefaultRatePct(String(taxCfg.defaultRateBps / 100));
      setDefaultBankId(taxCfg.defaultBankLedgerId ?? '');
      setBankLedgers(lList.filter((l) => !l.isDeleted && isBankGroup(l.groupId, gList)));
    });
  }, [activeCompany]);

  const handleToggleInventoryFeature = async (patch: {
    enableInventory?: boolean;
    enableGodowns?: boolean;
    enableGst?: boolean;
    enableTds?: boolean;
  }) => {
    if (!activeCompany) return;
    setInventoryNotice(null);
    setTaxNotice(null);
    try {
      await updateCompanyFeatures(activeCompany.id, patch);
      await refreshCompanies();
      setInventoryNotice(t('inventory.settingsSaved'));
      setTaxNotice(t('tax.settingsSaved'));
    } catch (err) {
      setInventoryNotice(formatError(err));
      setTaxNotice(formatError(err));
    }
  };

  const handleSaveGstProfileAndTaxSettings = async () => {
    if (!activeCompany) return;
    setTaxNotice(null);
    try {
      await updateCompanyGstProfile(activeCompany.id, {
        state: gstStateInput,
        gstin: gstinInput,
        gstRegistrationType: gstRegType,
      });
      await saveCompanyTaxSettings(activeCompany.dbName, {
        roundingPolicy,
        defaultRateBps: Math.round(Number(defaultRatePct || '18') * 100),
        defaultBankLedgerId: defaultBankId,
      });
      await refreshCompanies();
      setTaxNotice(t('tax.settingsSaved'));
    } catch (err) {
      setTaxNotice(formatError(err));
    }
  };

  const handleAutoCreateTaxLedgers = async () => {
    if (!activeCompany) return;
    setTaxNotice(null);
    try {
      const res = await createStandardTaxLedgers(activeCompany.dbName, {
        includeTds: Boolean(activeCompany.features.enableTds),
      });
      setTaxNotice(
        t('tax.taxLedgersCreatedMsg', {
          created: res.created.length,
          existing: res.existing.length,
        })
      );
    } catch (err) {
      setTaxNotice(formatError(err));
    }
  };

  const handleChangeValuationMethod = async (next: StockValuationMethod) => {
    if (!activeCompany) return;
    setInventoryNotice(null);
    try {
      const saved = await setStockValuationMethod(activeCompany.dbName, next);
      setValuationMethodState(saved);
      setInventoryNotice(t('inventory.settingsSaved'));
    } catch (err) {
      setInventoryNotice(formatError(err));
    }
  };

  const handleSaveAgeingBuckets = async () => {
    if (!activeCompany) return;
    setAgeingNotice(null);
    try {
      const parsed = ageingInput
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n) && ageingInput.trim().length > 0);
      const saved = await setAgeingBuckets(activeCompany.dbName, parsed);
      setAgeingInput(saved.join(', '));
      setAgeingNotice(t('routes.settings.ageingSaved'));
    } catch (err) {
      setAgeingNotice(formatError(err));
    }
  };

  const handleSaveLockDate = async (nextVal: string | null) => {
    if (!activeCompany) return;
    setLockNotice(null);
    try {
      await setLockDate(activeCompany.dbName, nextVal);
      setLockDateInput(nextVal ?? '');
      setLockNotice(t('routes.settings.lockDateSaved'));
    } catch (err) {
      setLockNotice(formatError(err));
    }
  };

  const currentLang: AppLanguage = i18n.language === 'hi' ? 'hi' : 'en';

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('routes.settings.title')}</h1>
          <p className="page-subtitle">{t('routes.settings.subtitle')}</p>
        </div>
      </div>

      <div className="settings-stack">
        {auth?.session && (
          <section className="settings-row" data-testid="settings-profile-section">
            <div className="settings-row-info flex items-center gap-3">
              {auth.session.avatarDataUrl ? (
                <img
                  src={auth.session.avatarDataUrl}
                  alt={auth.session.fullName}
                  className="size-11 rounded-full border border-border object-cover"
                />
              ) : (
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-muted/50 text-primary">
                  <User size={20} aria-hidden="true" />
                </span>
              )}
              <div>
                <h2>{auth.session.fullName}</h2>
                <p>
                  @{auth.session.username} • {t('auth.profileSubtitle')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] gap-1.5 px-4"
                onClick={() => {
                  setProfileOpen(true);
                }}
                data-testid="settings-profile-btn"
              >
                <User size={16} aria-hidden="true" />
                <span>{t('auth.profileTitle')}</span>
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-[44px] gap-1.5 px-4"
                onClick={() => {
                  void navigate('/', { replace: true });
                  auth.signOut();
                }}
                data-testid="settings-signout-btn"
              >
                <LogOut size={16} aria-hidden="true" />
                <span>{t('auth.signOutBtn')}</span>
              </Button>
            </div>
          </section>
        )}

        {simpleModeEnabled && (
          <section className="settings-row" data-testid="settings-mode-section">
            <div className="settings-row-info">
              <h2>{t('modeChooser.settingsTitle')}</h2>
              <p>{t('modeChooser.settingsDesc')}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] gap-1.5 px-4"
              onClick={() => {
                void navigate('/', { replace: true });
                openModeChooser();
              }}
              data-testid="settings-change-mode-btn"
            >
              <ArrowLeftRight size={16} aria-hidden="true" />
              <span>{t('modeChooser.changeModeBtn')}</span>
            </Button>
          </section>
        )}

        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('routes.settings.languageSection')}</h2>
            <p>{t('routes.settings.languageHelp')}</p>
          </div>
          <div
            className="segmented-group"
            role="group"
            aria-label={t('routes.settings.languageSection')}
            data-testid="settings-lang-switcher"
          >
            <Button
              type="button"
              variant={currentLang === 'en' ? 'default' : 'outline'}
              className="min-h-[44px] px-3.5"
              aria-pressed={currentLang === 'en'}
              onClick={() => void changeAppLanguage('en')}
            >
              English
            </Button>
            <Button
              type="button"
              variant={currentLang === 'hi' ? 'default' : 'outline'}
              className="min-h-[44px] px-3.5"
              aria-pressed={currentLang === 'hi'}
              onClick={() => void changeAppLanguage('hi')}
            >
              हिन्दी
            </Button>
          </div>
        </section>

        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('routes.settings.themeSection')}</h2>
          </div>
          <div
            className="segmented-group"
            role="group"
            aria-label={t('routes.settings.themeSection')}
            data-testid="settings-theme-switcher"
          >
            <Button
              type="button"
              variant={theme === 'light' ? 'default' : 'outline'}
              className="min-h-[44px] px-3.5"
              aria-pressed={theme === 'light'}
              onClick={() => {
                setTheme('light');
              }}
            >
              {t('routes.settings.themeLight')}
            </Button>
            <Button
              type="button"
              variant={theme === 'dark' ? 'default' : 'outline'}
              className="min-h-[44px] px-3.5"
              aria-pressed={theme === 'dark'}
              onClick={() => {
                setTheme('dark');
              }}
            >
              {t('routes.settings.themeDark')}
            </Button>
          </div>
        </section>

        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('routes.settings.fontSizeSection')}</h2>
          </div>
          <div
            className="segmented-group"
            role="group"
            aria-label={t('routes.settings.fontSizeSection')}
            data-testid="settings-fontsize-switcher"
          >
            {FONT_SIZES.map((item) => (
              <Button
                key={item.value}
                type="button"
                variant={fontSize === item.value ? 'default' : 'outline'}
                className="min-h-[44px] px-3.5"
                aria-pressed={fontSize === item.value}
                onClick={() => {
                  setFontSize(item.value);
                }}
              >
                {t(item.labelKey)}
              </Button>
            ))}
          </div>
        </section>

        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('routes.settings.lockDateSection')}</h2>
            <p>{t('routes.settings.lockDateHelp')}</p>
            {lockNotice && <p>{lockNotice}</p>}
          </div>
          {activeCompany ? (
            <div className="toolbar-actions">
              <input
                type="date"
                aria-label={t('routes.settings.lockDateLabel')}
                value={lockDateInput}
                onChange={(e) => {
                  setLockDateInput(e.target.value);
                }}
                className="filter-select"
                data-testid="settings-lock-date-input"
              />
              <Button
                type="button"
                variant="default"
                className="min-h-[44px] px-4"
                onClick={() => void handleSaveLockDate(lockDateInput || null)}
                data-testid="settings-lock-date-save"
              >
                {t('routes.settings.saveLockDate')}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3"
                onClick={() => void handleSaveLockDate(null)}
              >
                {t('routes.settings.clearLockDate')}
              </Button>
            </div>
          ) : (
            <span className="ledger-alias">{t('routes.settings.lockDateNeedCompany')}</span>
          )}
        </section>

        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('routes.settings.ageingSection')}</h2>
            <p>{t('routes.settings.ageingHelp')}</p>
            {ageingNotice && <p data-testid="settings-ageing-notice">{ageingNotice}</p>}
          </div>
          {activeCompany ? (
            <div className="toolbar-actions">
              <input
                type="text"
                aria-label={t('routes.settings.ageingLabel')}
                value={ageingInput}
                onChange={(e) => {
                  setAgeingInput(e.target.value);
                }}
                placeholder="30, 60, 90"
                className="filter-select"
                data-testid="settings-ageing-input"
              />
              <Button
                type="button"
                variant="default"
                className="min-h-[44px] px-4"
                onClick={() => void handleSaveAgeingBuckets()}
                data-testid="settings-ageing-save"
              >
                {t('routes.settings.saveAgeing')}
              </Button>
            </div>
          ) : (
            <span className="ledger-alias">{t('routes.settings.lockDateNeedCompany')}</span>
          )}
        </section>

        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('inventory.settingsSection')}</h2>
            <p>{t('inventory.settingsHelp')}</p>
            {inventoryNotice && <p data-testid="settings-inventory-notice">{inventoryNotice}</p>}
          </div>
          {activeCompany ? (
            <div className="form-stack w-full md:w-auto md:min-w-[260px]">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={activeCompany.features.enableInventory}
                  onChange={(e) => {
                    void handleToggleInventoryFeature({ enableInventory: e.target.checked });
                  }}
                  data-testid="settings-enable-inventory-checkbox"
                />
                <span>{t('routes.companies.wizard.enableInventory')}</span>
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={Boolean(activeCompany.features.enableGodowns)}
                  disabled={!activeCompany.features.enableInventory}
                  onChange={(e) => {
                    void handleToggleInventoryFeature({ enableGodowns: e.target.checked });
                  }}
                  data-testid="settings-enable-godowns-checkbox"
                />
                <span>{t('routes.companies.wizard.enableGodowns')}</span>
              </label>
              <div
                className="segmented-group"
                role="group"
                aria-label={t('inventory.valuationMethod')}
              >
                <button
                  type="button"
                  className={`segment-btn${valuationMethod === 'weighted_average' ? ' is-active' : ''}`}
                  onClick={() => void handleChangeValuationMethod('weighted_average')}
                  data-testid="settings-valuation-avg"
                >
                  {t('inventory.methods.weighted_average')}
                </button>
                <button
                  type="button"
                  className={`segment-btn${valuationMethod === 'fifo' ? ' is-active' : ''}`}
                  onClick={() => void handleChangeValuationMethod('fifo')}
                  data-testid="settings-valuation-fifo"
                >
                  {t('inventory.methods.fifo')}
                </button>
              </div>
            </div>
          ) : (
            <span className="ledger-alias">{t('routes.settings.lockDateNeedCompany')}</span>
          )}
        </section>

        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('tax.settingsSectionTitle')}</h2>
            <p>{t('tax.settingsSectionHelp')}</p>
            <p className="ledger-alias">{t('tax.caDisclaimer')}</p>
            {taxNotice && <p data-testid="settings-tax-notice">{taxNotice}</p>}
          </div>
          {activeCompany ? (
            <div className="form-stack w-full md:w-auto md:min-w-[300px]">
              <div className="checkbox-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={activeCompany.features.enableGst}
                    onChange={(e) => {
                      void handleToggleInventoryFeature({ enableGst: e.target.checked });
                    }}
                    data-testid="settings-enable-gst-checkbox"
                  />
                  <span>{t('routes.companies.wizard.enableGst')}</span>
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={Boolean(activeCompany.features.enableTds)}
                    onChange={(e) => {
                      void handleToggleInventoryFeature({ enableTds: e.target.checked });
                    }}
                    data-testid="settings-enable-tds-checkbox"
                  />
                  <span>{t('tax.enableTds')}</span>
                </label>
              </div>
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('tax.companyRegTypeLabel')}</span>
                  <select
                    value={gstRegType}
                    onChange={(e) => {
                      setGstRegType(e.target.value as GstRegistrationType);
                    }}
                    data-testid="settings-gst-reg-select"
                  >
                    <option value="Regular">{t('tax.regTypes.Regular')}</option>
                    <option value="Composition">{t('tax.regTypes.Composition')}</option>
                    <option value="Unregistered">{t('tax.regTypes.Unregistered')}</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('routes.companies.wizard.stateLabel')}</span>
                  <select
                    value={gstStateInput}
                    onChange={(e) => {
                      setGstStateInput(e.target.value);
                    }}
                    data-testid="settings-gst-state-select"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.name}>
                        {st.code} - {st.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('routes.companies.wizard.gstinLabel')}</span>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstinInput}
                    onChange={(e) => {
                      setGstinInput(e.target.value.toUpperCase());
                    }}
                    data-testid="settings-gstin-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.roundingPolicyLabel')}</span>
                  <select
                    value={roundingPolicy}
                    onChange={(e) => {
                      setRoundingPolicy(e.target.value as GstRoundingPolicy);
                    }}
                    data-testid="settings-rounding-policy-select"
                  >
                    <option value="invoice">{t('tax.roundingInvoice')}</option>
                    <option value="line">{t('tax.roundingLine')}</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('tax.defaultGstRateLabel')}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.25"
                    value={defaultRatePct}
                    onChange={(e) => {
                      setDefaultRatePct(e.target.value);
                    }}
                    data-testid="settings-default-gst-rate-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.invoiceBankLabel')}</span>
                  <select
                    value={defaultBankId}
                    onChange={(e) => {
                      setDefaultBankId(e.target.value);
                    }}
                  >
                    <option value="">{t('tax.autoFirstBank')}</option>
                    {bankLedgers.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="toolbar-actions">
                <Button
                  type="button"
                  variant="default"
                  className="min-h-[44px] px-4"
                  onClick={() => void handleSaveGstProfileAndTaxSettings()}
                  data-testid="settings-save-gst-btn"
                >
                  {t('tax.saveGstSettingsBtn')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] px-3"
                  onClick={() => void handleAutoCreateTaxLedgers()}
                  data-testid="settings-autocreate-tax-ledgers-btn"
                >
                  {t('tax.autoCreateTaxLedgersBtn')}
                </Button>
              </div>
            </div>
          ) : (
            <span className="ledger-alias">{t('routes.settings.lockDateNeedCompany')}</span>
          )}
        </section>

        <AppLockSettingsCard />

        <YearEndSection />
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
    </div>
  );
}
