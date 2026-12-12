import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, X } from 'lucide-react';
import { GST_TDS_RATES_VERIFIED_ISO } from '../../accounting/defaultTaxMasters';
import type {
  GstRateRuleRecord,
  GstRateScope,
  HsnSacRecord,
  LedgerRecord,
  StockItemRecord,
  TdsNatureRecord,
} from '../../accounting/types';
import { formatDisplayDate, todayIso } from '../../core/dates';
import { formatINR, toPaise } from '../../core/money';
import {
  createGstRateRule,
  createHsnSacCode,
  createStandardTaxLedgers,
  listGstRateRules,
  listHsnSacCodes,
  listStockItems,
  listTdsNatures,
  saveTdsNature,
  softDeleteGstRateRule,
  softDeleteHsnSacCode,
  softDeleteTdsNature,
} from '../../data/repositories';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';

interface TaxMastersPanelProps {
  dbName: string;
  ledgers: readonly LedgerRecord[];
  onLedgersChanged: () => Promise<void>;
}

type TaxSubTab = 'gst_rates' | 'hsn_sac' | 'tds_natures';

export function TaxMastersPanel({ dbName, ledgers, onLedgersChanged }: TaxMastersPanelProps) {
  const { t } = useTranslation();
  const formatError = useDomainErrorMessage();

  const [subTab, setSubTab] = useState<TaxSubTab>('gst_rates');
  const [rates, setRates] = useState<GstRateRuleRecord[]>([]);
  const [hsnList, setHsnList] = useState<HsnSacRecord[]>([]);
  const [tdsNatures, setTdsNatures] = useState<TdsNatureRecord[]>([]);
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add GST Rate modal
  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [rateScope, setRateScope] = useState<GstRateScope>('default');
  const [rateTargetKey, setRateTargetKey] = useState('');
  const [rateLabel, setRateLabel] = useState('');
  const [ratePct, setRatePct] = useState('18');
  const [cessPct, setCessPct] = useState('0');
  const [rateEffectiveIso, setRateEffectiveIso] = useState(() => todayIso());

  // Add HSN/SAC modal
  const [hsnModalOpen, setHsnModalOpen] = useState(false);
  const [hsnCode, setHsnCode] = useState('');
  const [hsnKind, setHsnKind] = useState<'HSN' | 'SAC'>('HSN');
  const [hsnDesc, setHsnDesc] = useState('');

  // Add TDS Nature modal
  const [tdsModalOpen, setTdsModalOpen] = useState(false);
  const [tdsSection, setTdsSection] = useState('194C');
  const [tdsName, setTdsName] = useState('');
  const [tdsIndPct, setTdsIndPct] = useState('1');
  const [tdsOthersPct, setTdsOthersPct] = useState('2');
  const [tdsNoPanPct, setTdsNoPanPct] = useState('20');
  const [tdsSingleRs, setTdsSingleRs] = useState('30000');
  const [tdsAnnualRs, setTdsAnnualRs] = useState('100000');
  const [tdsEffectiveIso, setTdsEffectiveIso] = useState(() => todayIso());

  const loadAll = useCallback(async () => {
    const [rList, hList, tList, siList] = await Promise.all([
      listGstRateRules(dbName),
      listHsnSacCodes(dbName),
      listTdsNatures(dbName),
      listStockItems(dbName),
    ]);
    setRates(rList);
    setHsnList(hList);
    setTdsNatures(tList);
    setStockItems(siList);
  }, [dbName]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const taxLedgersCount = ledgers.filter((l) => Boolean(l.taxLedgerRole)).length;

  const handleAutoCreateTaxLedgers = async () => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await createStandardTaxLedgers(dbName, { includeTds: true });
      setNotice(
        t('tax.taxLedgersCreatedMsg', {
          created: res.created.length,
          existing: res.existing.length,
        })
      );
      await onLedgersChanged();
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleSaveRate = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await createGstRateRule(dbName, {
        scope: rateScope,
        targetKey: rateScope === 'default' ? undefined : rateTargetKey,
        label: rateLabel,
        gstRateBps: Math.round(Number(ratePct) * 100),
        cessRateBps: Math.round(Number(cessPct || '0') * 100),
        effectiveFromIso: rateEffectiveIso,
      });
      setRateModalOpen(false);
      await loadAll();
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleSaveHsn = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await createHsnSacCode(dbName, { code: hsnCode, kind: hsnKind, description: hsnDesc });
      setHsnModalOpen(false);
      setHsnCode('');
      setHsnDesc('');
      await loadAll();
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleSaveTds = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await saveTdsNature(dbName, {
        section: tdsSection,
        name: tdsName,
        rateIndHufBps: Math.round(Number(tdsIndPct) * 100),
        rateOthersBps: Math.round(Number(tdsOthersPct) * 100),
        noPanRateBps: Math.round(Number(tdsNoPanPct) * 100),
        singleThresholdPaise: toPaise(tdsSingleRs || '0'),
        annualThresholdPaise: toPaise(tdsAnnualRs || '0'),
        effectiveFromIso: tdsEffectiveIso,
      });
      setTdsModalOpen(false);
      setTdsName('');
      await loadAll();
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  return (
    <div className="form-stack" data-testid="tax-masters-panel">
      <div className="opening-summary-banner is-balanced">
        <div className="opening-summary-row">
          <span>
            {t('tax.verifiedRatesNotice', { date: GST_TDS_RATES_VERIFIED_ISO })} —{' '}
            <strong>{t('tax.caDisclaimer')}</strong>
          </span>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={() => void handleAutoCreateTaxLedgers()}
            data-testid="tax-masters-autocreate-btn"
          >
            {t('tax.autoCreateTaxLedgersBtn')} ({taxLedgersCount})
          </button>
        </div>
      </div>

      {notice && (
        <div className="placeholder-banner" role="status">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="error-banner" role="alert">
          {errorMsg}
        </div>
      )}

      <div className="segmented-group" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'gst_rates'}
          className={`segment-btn${subTab === 'gst_rates' ? ' is-active' : ''}`}
          onClick={() => {
            setSubTab('gst_rates');
          }}
          data-testid="tax-subtab-rates"
        >
          {t('tax.tabs.gstRates')} ({rates.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'hsn_sac'}
          className={`segment-btn${subTab === 'hsn_sac' ? ' is-active' : ''}`}
          onClick={() => {
            setSubTab('hsn_sac');
          }}
          data-testid="tax-subtab-hsn"
        >
          {t('tax.tabs.hsnSac')} ({hsnList.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'tds_natures'}
          className={`segment-btn${subTab === 'tds_natures' ? ' is-active' : ''}`}
          onClick={() => {
            setSubTab('tds_natures');
          }}
          data-testid="tax-subtab-tds"
        >
          {t('tax.tabs.tdsNatures')} ({tdsNatures.length})
        </button>
      </div>

      {subTab === 'gst_rates' && (
        <div className="form-stack">
          <div className="toolbar-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setRateScope('default');
                setRateTargetKey('');
                setRateLabel('');
                setRatePct('18');
                setCessPct('0');
                setRateModalOpen(true);
              }}
              data-testid="create-gst-rate-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t('tax.createGstRateBtn')}</span>
            </button>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('tax.fields.label')}</th>
                  <th>{t('tax.fields.scope')}</th>
                  <th>{t('tax.fields.target')}</th>
                  <th style={{ textAlign: 'right' }}>{t('inventory.fields.gstRate')}</th>
                  <th style={{ textAlign: 'right' }}>Cess %</th>
                  <th>{t('tax.fields.effectiveFrom')}</th>
                  <th style={{ width: 64 }} />
                </tr>
              </thead>
              <tbody>
                {rates.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.label}</strong>
                    </td>
                    <td>{r.scope}</td>
                    <td>{r.targetKey ?? '—'}</td>
                    <td style={{ textAlign: 'right' }}>{String(r.gstRateBps / 100)}%</td>
                    <td style={{ textAlign: 'right' }}>{String(r.cessRateBps / 100)}%</td>
                    <td>{formatDisplayDate(r.effectiveFromIso)}</td>
                    <td>
                      <button
                        type="button"
                        className="icon-btn is-danger"
                        aria-label={t('common.delete')}
                        onClick={() => void softDeleteGstRateRule(dbName, r.id).then(loadAll)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'hsn_sac' && (
        <div className="form-stack">
          <div className="toolbar-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setHsnModalOpen(true);
              }}
              data-testid="create-hsn-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t('tax.createHsnBtn')}</span>
            </button>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('tax.fields.hsnCode')}</th>
                  <th>{t('tax.fields.kind')}</th>
                  <th>{t('tax.fields.description')}</th>
                  <th style={{ width: 64 }} />
                </tr>
              </thead>
              <tbody>
                {hsnList.map((h) => (
                  <tr key={h.id}>
                    <td>
                      <strong>{h.code}</strong>
                    </td>
                    <td>{h.kind}</td>
                    <td>{h.description}</td>
                    <td>
                      <button
                        type="button"
                        className="icon-btn is-danger"
                        aria-label={t('common.delete')}
                        onClick={() => void softDeleteHsnSacCode(dbName, h.id).then(loadAll)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'tds_natures' && (
        <div className="form-stack">
          <div className="toolbar-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setTdsModalOpen(true);
              }}
              data-testid="create-tds-nature-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t('tax.createTdsNatureBtn')}</span>
            </button>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('tax.fields.section')}</th>
                  <th>{t('tax.fields.natureName')}</th>
                  <th style={{ textAlign: 'right' }}>{t('tax.tdsCategories.ind_huf')}</th>
                  <th style={{ textAlign: 'right' }}>{t('tax.tdsCategories.others')}</th>
                  <th style={{ textAlign: 'right' }}>{t('tax.fields.noPanRate')}</th>
                  <th style={{ textAlign: 'right' }}>{t('tax.fields.singleThreshold')}</th>
                  <th style={{ textAlign: 'right' }}>{t('tax.fields.annualThreshold')}</th>
                  <th>{t('tax.fields.effectiveFrom')}</th>
                  <th style={{ width: 64 }} />
                </tr>
              </thead>
              <tbody>
                {tdsNatures.map((n) => (
                  <tr key={n.id}>
                    <td>
                      <strong>{n.section}</strong>
                    </td>
                    <td>{n.name}</td>
                    <td style={{ textAlign: 'right' }}>{String(n.rateIndHufBps / 100)}%</td>
                    <td style={{ textAlign: 'right' }}>{String(n.rateOthersBps / 100)}%</td>
                    <td style={{ textAlign: 'right' }}>{String(n.noPanRateBps / 100)}%</td>
                    <td style={{ textAlign: 'right' }}>{formatINR(n.singleThresholdPaise)}</td>
                    <td style={{ textAlign: 'right' }}>{formatINR(n.annualThresholdPaise)}</td>
                    <td>{formatDisplayDate(n.effectiveFromIso)}</td>
                    <td>
                      <button
                        type="button"
                        className="icon-btn is-danger"
                        aria-label={t('common.delete')}
                        onClick={() => void softDeleteTdsNature(dbName, n.id).then(loadAll)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GST Rate Rule Modal */}
      {rateModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-panel" role="dialog" aria-modal="true" data-testid="gst-rate-modal">
            <div className="modal-header">
              <h2 className="modal-title">{t('tax.createGstRateBtn')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setRateModalOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveRate(e)} className="form-stack">
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('tax.fields.scope')}</span>
                  <select
                    value={rateScope}
                    onChange={(e) => {
                      setRateScope(e.target.value as GstRateScope);
                      setRateTargetKey('');
                    }}
                    data-testid="gst-rate-scope-select"
                  >
                    <option value="default">Company Default</option>
                    <option value="hsn">HSN / SAC</option>
                    <option value="stock_item">Stock Item</option>
                    <option value="ledger">Ledger</option>
                  </select>
                </label>
                {rateScope !== 'default' && (
                  <label className="form-field">
                    <span>{t('tax.fields.target')}</span>
                    {rateScope === 'stock_item' ? (
                      <select
                        value={rateTargetKey}
                        onChange={(e) => {
                          setRateTargetKey(e.target.value);
                        }}
                      >
                        <option value="">—</option>
                        {stockItems.map((si) => (
                          <option key={si.id} value={si.id}>
                            {si.name}
                          </option>
                        ))}
                      </select>
                    ) : rateScope === 'ledger' ? (
                      <select
                        value={rateTargetKey}
                        onChange={(e) => {
                          setRateTargetKey(e.target.value);
                        }}
                      >
                        <option value="">—</option>
                        {ledgers.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        value={rateTargetKey}
                        onChange={(e) => {
                          setRateTargetKey(e.target.value.toUpperCase());
                        }}
                        placeholder="8517 / 9983"
                        data-testid="gst-rate-target-input"
                      />
                    )}
                  </label>
                )}
                <label className="form-field">
                  <span>{t('tax.fields.label')}</span>
                  <input
                    type="text"
                    required
                    value={rateLabel}
                    onChange={(e) => {
                      setRateLabel(e.target.value);
                    }}
                    data-testid="gst-rate-label-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.gstRate')}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.25"
                    required
                    value={ratePct}
                    onChange={(e) => {
                      setRatePct(e.target.value);
                    }}
                    data-testid="gst-rate-pct-input"
                  />
                </label>
                <label className="form-field">
                  <span>Cess %</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.25"
                    value={cessPct}
                    onChange={(e) => {
                      setCessPct(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.fields.effectiveFrom')}</span>
                  <input
                    type="date"
                    required
                    value={rateEffectiveIso}
                    onChange={(e) => {
                      setRateEffectiveIso(e.target.value);
                    }}
                    data-testid="gst-rate-effective-input"
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setRateModalOpen(false);
                  }}
                >
                  {t('routes.companies.cancelAction')}
                </button>
                <button
                  type="submit"
                  className="icon-btn is-primary"
                  data-testid="gst-rate-save-btn"
                >
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HSN/SAC Modal */}
      {hsnModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-panel" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">{t('tax.createHsnBtn')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setHsnModalOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveHsn(e)} className="form-stack">
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('tax.fields.kind')}</span>
                  <select
                    value={hsnKind}
                    onChange={(e) => {
                      setHsnKind(e.target.value as 'HSN' | 'SAC');
                    }}
                  >
                    <option value="HSN">HSN</option>
                    <option value="SAC">SAC</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('tax.fields.hsnCode')}</span>
                  <input
                    type="text"
                    required
                    value={hsnCode}
                    onChange={(e) => {
                      setHsnCode(e.target.value);
                    }}
                    placeholder="8517"
                    data-testid="hsn-code-input"
                  />
                </label>
                <label className="form-field form-field-wide">
                  <span>{t('tax.fields.description')}</span>
                  <input
                    type="text"
                    required
                    value={hsnDesc}
                    onChange={(e) => {
                      setHsnDesc(e.target.value);
                    }}
                    data-testid="hsn-desc-input"
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setHsnModalOpen(false);
                  }}
                >
                  {t('routes.companies.cancelAction')}
                </button>
                <button type="submit" className="icon-btn is-primary" data-testid="hsn-save-btn">
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TDS Nature Modal */}
      {tdsModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-panel" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">{t('tax.createTdsNatureBtn')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setTdsModalOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveTds(e)} className="form-stack">
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('tax.fields.section')}</span>
                  <input
                    type="text"
                    required
                    value={tdsSection}
                    onChange={(e) => {
                      setTdsSection(e.target.value.toUpperCase());
                    }}
                    data-testid="tds-section-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.fields.natureName')}</span>
                  <input
                    type="text"
                    required
                    value={tdsName}
                    onChange={(e) => {
                      setTdsName(e.target.value);
                    }}
                    data-testid="tds-name-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.tdsCategories.ind_huf')} (%)</span>
                  <input
                    type="number"
                    step="0.25"
                    required
                    value={tdsIndPct}
                    onChange={(e) => {
                      setTdsIndPct(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.tdsCategories.others')} (%)</span>
                  <input
                    type="number"
                    step="0.25"
                    required
                    value={tdsOthersPct}
                    onChange={(e) => {
                      setTdsOthersPct(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.fields.noPanRate')} (%)</span>
                  <input
                    type="number"
                    step="0.25"
                    required
                    value={tdsNoPanPct}
                    onChange={(e) => {
                      setTdsNoPanPct(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.fields.singleThreshold')} (₹)</span>
                  <input
                    type="number"
                    step="1"
                    value={tdsSingleRs}
                    onChange={(e) => {
                      setTdsSingleRs(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.fields.annualThreshold')} (₹)</span>
                  <input
                    type="number"
                    step="1"
                    value={tdsAnnualRs}
                    onChange={(e) => {
                      setTdsAnnualRs(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('tax.fields.effectiveFrom')}</span>
                  <input
                    type="date"
                    required
                    value={tdsEffectiveIso}
                    onChange={(e) => {
                      setTdsEffectiveIso(e.target.value);
                    }}
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setTdsModalOpen(false);
                  }}
                >
                  {t('routes.companies.cancelAction')}
                </button>
                <button type="submit" className="icon-btn is-primary" data-testid="tds-save-btn">
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
