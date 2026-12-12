import { useMemo, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { STARTER_TEMPLATES, type StarterTemplateId } from '../../accounting/starterTemplates';
import type { GstRegistrationType } from '../../accounting/types';
import { getFinancialYearRange, todayIso } from '../../core/dates';
import { INDIAN_STATES } from '../../core/validation';
import { createStandardTaxLedgers } from '../../data/repositories';
import { FREE_LEDGER_LIMIT } from '../../license/limits';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useCompany } from './useCompany';

export function CompanyWizardModal() {
  const { t } = useTranslation();
  const { isWizardOpen, closeWizard, createCompanyAndSeed } = useCompany();
  const formatError = useDomainErrorMessage();

  const defaultFyStart = useMemo(() => getFinancialYearRange(todayIso()).startIso, []);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [stateName, setStateName] = useState('Maharashtra');
  const [fyStartIso, setFyStartIso] = useState(defaultFyStart);
  const [booksBeginIso, setBooksBeginIso] = useState(defaultFyStart);
  const [gstin, setGstin] = useState('');
  const [gstRegistrationType, setGstRegistrationType] = useState<GstRegistrationType>('Regular');
  const [currencySymbol, setCurrencySymbol] = useState('₹');
  const [enableGst, setEnableGst] = useState(true);
  const [enableTds, setEnableTds] = useState(false);
  const [autoCreateTaxLedgers, setAutoCreateTaxLedgers] = useState(false);
  const [enableInventory, setEnableInventory] = useState(false);
  const [enableGodowns, setEnableGodowns] = useState(false);
  const [enableBillWise, setEnableBillWise] = useState(true);

  const [templateId, setTemplateId] = useState<StarterTemplateId | 'none'>('none');
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeTemplate = useMemo(
    () => STARTER_TEMPLATES.find((tpl) => tpl.id === templateId) ?? null,
    [templateId]
  );

  const selectedTemplateLedgers = useMemo(() => {
    if (!activeTemplate) return [];
    return activeTemplate.ledgers.filter((item) => selectedKeys[item.key] ?? true);
  }, [activeTemplate, selectedKeys]);

  if (!isWizardOpen) return null;

  const handleTemplateChange = (nextId: StarterTemplateId | 'none') => {
    setTemplateId(nextId);
    const tpl = STARTER_TEMPLATES.find((item) => item.id === nextId);
    if (!tpl) {
      setSelectedKeys({});
      return;
    }
    const defaults: Record<string, boolean> = {};
    for (const item of tpl.ledgers) {
      defaults[item.key] = true;
    }
    setSelectedKeys(defaults);
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const templateInputs = selectedTemplateLedgers.map((item) => ({
        name: item.name,
        groupId: item.groupId,
        openingBalancePaise: 0,
        openingBalanceSide: item.defaultSide,
      }));
      const created = await createCompanyAndSeed(
        {
          name,
          address,
          state: stateName,
          fyStartIso,
          booksBeginIso,
          gstin: gstin.trim() || undefined,
          gstRegistrationType: enableGst ? gstRegistrationType : 'Unregistered',
          currencySymbol,
          features: {
            enableGst,
            enableInventory,
            enableGodowns: enableInventory && enableGodowns,
            enableBillWise,
            enableTds,
          },
        },
        templateInputs
      );
      if (autoCreateTaxLedgers && (enableGst || enableTds)) {
        await createStandardTaxLedgers(created.dbName, { includeTds: enableTds });
      }
      setName('');
      setAddress('');
      setGstin('');
      setAutoCreateTaxLedgers(false);
      setTemplateId('none');
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeWizard();
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="company-wizard-title"
        data-testid="company-wizard-modal"
      >
        <div className="modal-header">
          <div>
            <h2 id="company-wizard-title" className="modal-title">
              {t('routes.companies.wizard.title')}
            </h2>
            <p className="modal-subtitle">{t('routes.companies.wizard.subtitle')}</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={closeWizard}
            aria-label={t('shortcuts.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="form-stack">
          {errorMsg && (
            <div className="error-banner" role="alert">
              {errorMsg}
            </div>
          )}

          <div className="form-grid">
            <label className="form-field form-field-wide">
              <span>{t('routes.companies.wizard.nameLabel')}</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                placeholder={t('routes.companies.wizard.namePlaceholder')}
                data-testid="company-name-input"
              />
            </label>

            <label className="form-field form-field-wide">
              <span>{t('routes.companies.wizard.addressLabel')}</span>
              <input
                type="text"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                }}
                placeholder={t('routes.companies.wizard.addressPlaceholder')}
              />
            </label>

            <label className="form-field">
              <span>{t('routes.companies.wizard.stateLabel')}</span>
              <select
                value={stateName}
                onChange={(e) => {
                  setStateName(e.target.value);
                }}
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st.code} value={st.name}>
                    {st.code} - {st.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>{t('routes.companies.wizard.currencyLabel')}</span>
              <input
                type="text"
                maxLength={4}
                value={currencySymbol}
                onChange={(e) => {
                  setCurrencySymbol(e.target.value);
                }}
              />
            </label>

            <label className="form-field">
              <span>{t('routes.companies.wizard.fyStartLabel')}</span>
              <input
                type="date"
                required
                value={fyStartIso}
                onChange={(e) => {
                  setFyStartIso(e.target.value);
                }}
              />
            </label>

            <label className="form-field">
              <span>{t('routes.companies.wizard.booksBeginLabel')}</span>
              <input
                type="date"
                required
                value={booksBeginIso}
                onChange={(e) => {
                  setBooksBeginIso(e.target.value);
                }}
              />
            </label>

            <label className="form-field">
              <span>{t('routes.companies.wizard.gstinLabel')}</span>
              <input
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => {
                  setGstin(e.target.value.toUpperCase());
                }}
                placeholder={t('routes.companies.wizard.gstinPlaceholder')}
                data-testid="company-gstin-input"
              />
            </label>

            {enableGst && (
              <label className="form-field">
                <span>{t('tax.companyRegTypeLabel')}</span>
                <select
                  value={gstRegistrationType}
                  onChange={(e) => {
                    setGstRegistrationType(e.target.value as GstRegistrationType);
                  }}
                  data-testid="company-gst-reg-select"
                >
                  <option value="Regular">{t('tax.regTypes.Regular')}</option>
                  <option value="Composition">{t('tax.regTypes.Composition')}</option>
                  <option value="Unregistered">{t('tax.regTypes.Unregistered')}</option>
                </select>
              </label>
            )}
          </div>

          <fieldset className="form-fieldset">
            <legend>{t('routes.companies.wizard.featuresTitle')}</legend>
            <div className="checkbox-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={enableGst}
                  onChange={(e) => {
                    setEnableGst(e.target.checked);
                  }}
                />
                <span>{t('routes.companies.wizard.enableGst')}</span>
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={enableTds}
                  onChange={(e) => {
                    setEnableTds(e.target.checked);
                  }}
                />
                <span>{t('tax.enableTds')}</span>
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={enableInventory}
                  onChange={(e) => {
                    setEnableInventory(e.target.checked);
                  }}
                />
                <span>{t('routes.companies.wizard.enableInventory')}</span>
              </label>
              {enableInventory && (
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={enableGodowns}
                    onChange={(e) => {
                      setEnableGodowns(e.target.checked);
                    }}
                  />
                  <span>{t('routes.companies.wizard.enableGodowns')}</span>
                </label>
              )}
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={enableBillWise}
                  onChange={(e) => {
                    setEnableBillWise(e.target.checked);
                  }}
                />
                <span>{t('routes.companies.wizard.enableBillWise')}</span>
              </label>
              {(enableGst || enableTds) && (
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={autoCreateTaxLedgers}
                    onChange={(e) => {
                      setAutoCreateTaxLedgers(e.target.checked);
                    }}
                    data-testid="company-autocreate-tax-checkbox"
                  />
                  <span>{t('tax.wizardAutoCreateTaxLedgers')}</span>
                </label>
              )}
            </div>
          </fieldset>

          <fieldset className="form-fieldset">
            <legend>{t('routes.companies.wizard.templateTitle')}</legend>
            <select
              value={templateId}
              onChange={(e) => {
                handleTemplateChange(e.target.value as StarterTemplateId | 'none');
              }}
              aria-label={t('routes.companies.wizard.templateTitle')}
            >
              <option value="none">{t('routes.companies.wizard.templateNone')}</option>
              {STARTER_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {t(tpl.labelKey)}
                </option>
              ))}
            </select>

            {activeTemplate && (
              <div className="template-preview-box">
                <p className="modal-subtitle">{t(activeTemplate.descriptionKey)}</p>
                <div className="template-checklist">
                  {activeTemplate.ledgers.map((item) => {
                    const checked = selectedKeys[item.key] ?? true;
                    return (
                      <label key={item.key} className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedKeys((prev) => ({ ...prev, [item.key]: e.target.checked }));
                          }}
                        />
                        <span>{item.name}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="placeholder-banner">
                  {t('routes.companies.wizard.templateLimitNotice', {
                    count: selectedTemplateLedgers.length,
                    limit: FREE_LEDGER_LIMIT,
                  })}
                </div>
              </div>
            )}
          </fieldset>

          <div className="modal-actions">
            <button type="button" className="icon-btn" onClick={closeWizard}>
              {t('routes.companies.cancelAction')}
            </button>
            <button
              type="submit"
              className="icon-btn is-primary"
              disabled={submitting}
              data-testid="company-wizard-submit"
            >
              {t('routes.companies.wizard.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
