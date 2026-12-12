import { useEffect, useMemo, useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { isBankGroup, isDebtorOrCreditorGroup } from '../../accounting/groups';
import { isGroupInSubtree } from '../../accounting/groups';
import {
  normalSideForNature,
  type BalanceSide,
  type GroupRecord,
  type LedgerRecord,
  type PartyGstRegistrationType,
  type TdsDeducteeCategory,
  type TdsNatureRecord,
} from '../../accounting/types';
import { LimitExceededError } from '../../core/errors';
import { fromPaise, toPaise } from '../../core/money';
import { INDIAN_STATES } from '../../core/validation';
import { createLedger, listTdsNatures, updateLedger } from '../../data/repositories';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';

interface LedgerFormModalProps {
  open: boolean;
  dbName: string;
  groups: readonly GroupRecord[];
  editingLedger?: LedgerRecord | null;
  defaultName?: string;
  onClose: () => void;
  onSaved: (ledger: LedgerRecord) => void;
}

export function LedgerFormModal({
  open,
  dbName,
  groups,
  editingLedger,
  defaultName,
  onClose,
  onSaved,
}: LedgerFormModalProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const formatError = useDomainErrorMessage();
  const [limitExceeded, setLimitExceeded] = useState(false);

  const sortedGroups = useMemo(
    () => [...groups].filter((g) => !g.isDeleted).sort((a, b) => a.name.localeCompare(b.name)),
    [groups]
  );

  const initialGroupId =
    editingLedger?.groupId ?? sortedGroups[0]?.id ?? DEFAULT_GROUP_IDS.SUNDRY_DEBTORS;
  const initialGroup = sortedGroups.find((g) => g.id === initialGroupId);

  const [name, setName] = useState(editingLedger?.name ?? defaultName ?? '');
  const [alias, setAlias] = useState(editingLedger?.alias ?? '');
  const [groupId, setGroupId] = useState(initialGroupId);
  const [openingBalanceText, setOpeningBalanceText] = useState(
    editingLedger ? fromPaise(editingLedger.openingBalancePaise) : '0.00'
  );
  const [side, setSide] = useState<BalanceSide>(
    editingLedger?.openingBalanceSide ??
      (initialGroup ? normalSideForNature(initialGroup.nature) : 'Dr')
  );
  const [isBillWise, setIsBillWise] = useState(
    editingLedger?.isBillWise ?? isDebtorOrCreditorGroup(initialGroupId, sortedGroups)
  );

  // Party details (Debtors / Creditors)
  const [gstin, setGstin] = useState(editingLedger?.party?.gstin ?? '');
  const [partyGstRegType, setPartyGstRegType] = useState<PartyGstRegistrationType>(
    editingLedger?.party?.gstRegistrationType ??
      (editingLedger?.party?.gstin ? 'Regular' : 'Unregistered')
  );
  const [pan, setPan] = useState(editingLedger?.party?.pan ?? '');
  const [partyState, setPartyState] = useState(editingLedger?.party?.state ?? '');
  const [partyAddress, setPartyAddress] = useState(editingLedger?.party?.address ?? '');
  const [phone, setPhone] = useState(editingLedger?.party?.phone ?? '');
  const [email, setEmail] = useState(editingLedger?.party?.email ?? '');
  const [creditPeriodDays, setCreditPeriodDays] = useState(
    editingLedger?.party?.creditPeriodDays !== undefined
      ? String(editingLedger.party.creditPeriodDays)
      : ''
  );
  const [creditLimitText, setCreditLimitText] = useState(
    editingLedger?.party?.creditLimitPaise !== undefined
      ? fromPaise(editingLedger.party.creditLimitPaise)
      : ''
  );
  const [tdsDeductible, setTdsDeductible] = useState(Boolean(editingLedger?.tdsDeductible));
  const [tdsDeducteeCategory, setTdsDeducteeCategory] = useState<TdsDeducteeCategory>(
    editingLedger?.party?.tdsDeducteeCategory ?? 'ind_huf'
  );
  const [defaultTdsNatureId, setDefaultTdsNatureId] = useState(
    editingLedger?.defaultTdsNatureId ?? ''
  );

  // Trade / Expense HSN & GST rate
  const [hsnCode, setHsnCode] = useState(editingLedger?.hsnCode ?? '');
  const [gstRatePct, setGstRatePct] = useState(
    editingLedger?.gstRateBps !== undefined ? String(editingLedger.gstRateBps / 100) : ''
  );
  const [tdsNatures, setTdsNatures] = useState<TdsNatureRecord[]>([]);

  // Bank details
  const [bankName, setBankName] = useState(editingLedger?.bank?.bankName ?? '');
  const [accountNumber, setAccountNumber] = useState(editingLedger?.bank?.accountNumber ?? '');
  const [ifsc, setIfsc] = useState(editingLedger?.bank?.ifsc ?? '');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    void listTdsNatures(dbName).then(setTdsNatures);
  }, [dbName, open]);

  if (!open) return null;

  const isPartyGroup = isDebtorOrCreditorGroup(groupId, sortedGroups);
  const isBank = isBankGroup(groupId, sortedGroups);
  const isTradeTaxableGroup = isGroupInSubtree(
    groupId,
    [
      DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
      DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
      DEFAULT_GROUP_IDS.DIRECT_INCOMES,
      DEFAULT_GROUP_IDS.INDIRECT_INCOMES,
      DEFAULT_GROUP_IDS.DIRECT_EXPENSES,
      DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
    ],
    sortedGroups
  );

  const handleGroupChange = (nextGroupId: string) => {
    setGroupId(nextGroupId);
    if (!editingLedger) {
      const grp = sortedGroups.find((g) => g.id === nextGroupId);
      if (grp) {
        setSide(normalSideForNature(grp.nature));
      }
      setIsBillWise(isDebtorOrCreditorGroup(nextGroupId, sortedGroups));
    }
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setLimitExceeded(false);
    setSubmitting(true);
    try {
      const openingBalancePaise = toPaise(openingBalanceText || '0');
      const parsedPeriod =
        creditPeriodDays.trim() !== '' ? Number(creditPeriodDays.trim()) : undefined;
      const parsedLimit =
        creditLimitText.trim() !== '' ? toPaise(creditLimitText.trim()) : undefined;

      const partyPayload = isPartyGroup
        ? {
            gstin,
            gstRegistrationType: partyGstRegType,
            pan,
            state: partyState,
            address: partyAddress,
            phone,
            email,
            creditPeriodDays: parsedPeriod,
            creditLimitPaise: parsedLimit,
            tdsDeducteeCategory,
          }
        : undefined;

      const parsedGstRateBps =
        isTradeTaxableGroup && gstRatePct.trim() !== ''
          ? Math.round(Number(gstRatePct.trim()) * 100)
          : undefined;

      const bankPayload = isBank
        ? {
            bankName,
            accountNumber,
            ifsc,
          }
        : undefined;

      const saved = editingLedger
        ? await updateLedger(dbName, editingLedger.id, {
            name: editingLedger.isSystem ? undefined : name,
            alias,
            groupId: editingLedger.isSystem ? undefined : groupId,
            openingBalancePaise,
            openingBalanceSide: side,
            isBillWise,
            hsnCode: isTradeTaxableGroup ? hsnCode : undefined,
            gstRateBps: parsedGstRateBps,
            tdsDeductible: isPartyGroup || isTradeTaxableGroup ? tdsDeductible : undefined,
            defaultTdsNatureId: tdsDeductible ? defaultTdsNatureId || undefined : undefined,
            party: partyPayload,
            bank: bankPayload,
          })
        : await createLedger(dbName, {
            name,
            alias,
            groupId,
            openingBalancePaise,
            openingBalanceSide: side,
            isBillWise,
            hsnCode: isTradeTaxableGroup ? hsnCode : undefined,
            gstRateBps: parsedGstRateBps,
            tdsDeductible: isPartyGroup || isTradeTaxableGroup ? tdsDeductible : undefined,
            defaultTdsNatureId: tdsDeductible ? defaultTdsNatureId || undefined : undefined,
            party: partyPayload,
            bank: bankPayload,
          });

      onSaved(saved);
    } catch (err) {
      setLimitExceeded(err instanceof LimitExceededError);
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
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ledger-form-title"
        data-testid="ledger-form-modal"
      >
        <div className="modal-header">
          <h2 id="ledger-form-title" className="modal-title">
            {editingLedger ? t('ledgers.form.editTitle') : t('ledgers.form.createTitle')}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={t('shortcuts.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="form-stack">
          {errorMsg && (
            <div className="error-banner" role="alert" data-testid="ledger-form-error">
              <div className="toolbar-row" style={{ justifyContent: 'space-between' }}>
                <span>{errorMsg}</span>
                {limitExceeded && (
                  <button
                    type="button"
                    className="icon-btn is-primary"
                    onClick={() => {
                      onClose();
                      void navigate('/upgrade');
                    }}
                    data-testid="ledger-limit-upgrade-link"
                  >
                    {t('license.openUpgradeBtn')}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="form-grid">
            <label className="form-field">
              <span>{t('ledgers.form.nameLabel')}</span>
              <input
                type="text"
                required
                disabled={Boolean(editingLedger?.isSystem)}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                data-testid="ledger-name-input"
              />
            </label>

            <label className="form-field">
              <span>{t('ledgers.form.aliasLabel')}</span>
              <input
                type="text"
                value={alias}
                onChange={(e) => {
                  setAlias(e.target.value);
                }}
              />
            </label>

            <label className="form-field form-field-wide">
              <span>{t('ledgers.form.groupLabel')}</span>
              <select
                required
                disabled={Boolean(editingLedger?.isSystem)}
                value={groupId}
                onChange={(e) => {
                  handleGroupChange(e.target.value);
                }}
                data-testid="ledger-group-select"
              >
                {sortedGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.nature})
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>{t('ledgers.form.openingBalanceLabel')}</span>
              <input
                type="text"
                inputMode="decimal"
                value={openingBalanceText}
                onChange={(e) => {
                  setOpeningBalanceText(e.target.value);
                }}
                data-testid="ledger-opening-balance-input"
              />
            </label>

            <label className="form-field">
              <span>{t('ledgers.form.sideLabel')}</span>
              <select
                value={side}
                onChange={(e) => {
                  setSide(e.target.value as BalanceSide);
                }}
                data-testid="ledger-side-select"
              >
                <option value="Dr">Dr</option>
                <option value="Cr">Cr</option>
              </select>
            </label>
          </div>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={isBillWise}
              onChange={(e) => {
                setIsBillWise(e.target.checked);
              }}
            />
            <span>{t('ledgers.form.billWiseLabel')}</span>
          </label>

          {isPartyGroup && (
            <fieldset className="form-fieldset">
              <legend>{t('ledgers.form.partySection')}</legend>
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('ledgers.form.gstinLabel')}</span>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setGstin(val);
                      if (val.trim().length === 15) {
                        setPartyGstRegType('Regular');
                      }
                    }}
                    data-testid="ledger-gstin-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.partyRegTypeLabel')}</span>
                  <select
                    value={partyGstRegType}
                    onChange={(e) => {
                      setPartyGstRegType(e.target.value as PartyGstRegistrationType);
                    }}
                    data-testid="ledger-party-reg-select"
                  >
                    <option value="Regular">{t('tax.regTypes.Regular')}</option>
                    <option value="Composition">{t('tax.regTypes.Composition')}</option>
                    <option value="Unregistered">{t('tax.regTypes.Unregistered')}</option>
                    <option value="Consumer">{t('tax.regTypes.Consumer')}</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.panLabel')}</span>
                  <input
                    type="text"
                    maxLength={10}
                    value={pan}
                    onChange={(e) => {
                      setPan(e.target.value.toUpperCase());
                    }}
                    data-testid="ledger-pan-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.stateLabel')}</span>
                  <select
                    value={partyState}
                    onChange={(e) => {
                      setPartyState(e.target.value);
                    }}
                    data-testid="ledger-state-select"
                  >
                    <option value="">—</option>
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.name}>
                        {st.code} - {st.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.phoneLabel')}</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.emailLabel')}</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.creditPeriodLabel')}</span>
                  <input
                    type="number"
                    min={0}
                    value={creditPeriodDays}
                    onChange={(e) => {
                      setCreditPeriodDays(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.creditLimitLabel')}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={creditLimitText}
                    onChange={(e) => {
                      setCreditLimitText(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field form-field-wide">
                  <span>{t('ledgers.form.addressLabel')}</span>
                  <input
                    type="text"
                    value={partyAddress}
                    onChange={(e) => {
                      setPartyAddress(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.tdsCategoryLabel')}</span>
                  <select
                    value={tdsDeducteeCategory}
                    onChange={(e) => {
                      setTdsDeducteeCategory(e.target.value as TdsDeducteeCategory);
                    }}
                  >
                    <option value="ind_huf">{t('tax.tdsCategories.ind_huf')}</option>
                    <option value="others">{t('tax.tdsCategories.others')}</option>
                  </select>
                </label>
                <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={tdsDeductible}
                      onChange={(e) => {
                        setTdsDeductible(e.target.checked);
                      }}
                      data-testid="ledger-tds-deductible-checkbox"
                    />
                    <span>{t('tax.tdsDeductibleLabel')}</span>
                  </label>
                </div>
                {tdsDeductible && (
                  <label className="form-field">
                    <span>{t('tax.defaultTdsNatureLabel')}</span>
                    <select
                      value={defaultTdsNatureId}
                      onChange={(e) => {
                        setDefaultTdsNatureId(e.target.value);
                      }}
                    >
                      <option value="">—</option>
                      {tdsNatures.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.section} — {n.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </fieldset>
          )}

          {isTradeTaxableGroup && (
            <fieldset className="form-fieldset">
              <legend>{t('tax.ledgerGstTdsSection')}</legend>
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('inventory.fields.hsn')} / SAC</span>
                  <input
                    type="text"
                    value={hsnCode}
                    onChange={(e) => {
                      setHsnCode(e.target.value.toUpperCase());
                    }}
                    data-testid="ledger-hsn-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.gstRate')}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.25"
                    value={gstRatePct}
                    onChange={(e) => {
                      setGstRatePct(e.target.value);
                    }}
                    placeholder="18"
                    data-testid="ledger-gst-rate-input"
                  />
                </label>
                <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={tdsDeductible}
                      onChange={(e) => {
                        setTdsDeductible(e.target.checked);
                      }}
                    />
                    <span>{t('tax.tdsDeductibleLabel')}</span>
                  </label>
                </div>
                {tdsDeductible && (
                  <label className="form-field">
                    <span>{t('tax.defaultTdsNatureLabel')}</span>
                    <select
                      value={defaultTdsNatureId}
                      onChange={(e) => {
                        setDefaultTdsNatureId(e.target.value);
                      }}
                    >
                      <option value="">—</option>
                      {tdsNatures.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.section} — {n.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </fieldset>
          )}

          {isBank && (
            <fieldset className="form-fieldset">
              <legend>{t('ledgers.form.bankSection')}</legend>
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('ledgers.form.bankNameLabel')}</span>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => {
                      setBankName(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.accountNumberLabel')}</span>
                  <input
                    type="text"
                    value={accountNumber}
                    onChange={(e) => {
                      setAccountNumber(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.ifscLabel')}</span>
                  <input
                    type="text"
                    maxLength={11}
                    value={ifsc}
                    onChange={(e) => {
                      setIfsc(e.target.value.toUpperCase());
                    }}
                  />
                </label>
              </div>
            </fieldset>
          )}

          <div className="modal-actions">
            <button type="button" className="icon-btn" onClick={onClose}>
              {t('ledgers.form.cancel')}
            </button>
            <button
              type="submit"
              className="icon-btn is-primary"
              disabled={submitting}
              data-testid="ledger-save-btn"
            >
              {t('ledgers.form.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
