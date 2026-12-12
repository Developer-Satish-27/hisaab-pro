import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { STARTER_TEMPLATES, type StarterTemplateId } from '../../accounting/starterTemplates';
import type { GroupRecord, LedgerRecord } from '../../accounting/types';
import { createLedgersBulk } from '../../data/repositories';
import { FREE_LEDGER_LIMIT, getLedgerQuotaStatus } from '../../license/limits';
import { useEntitlement } from '../../license/useEntitlement';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';

interface StarterTemplatesPanelProps {
  dbName: string;
  groups: readonly GroupRecord[];
  ledgers: readonly LedgerRecord[];
  onApplied: () => Promise<void>;
}

export function StarterTemplatesPanel({
  dbName,
  groups,
  ledgers,
  onApplied,
}: StarterTemplatesPanelProps) {
  const { t } = useTranslation();
  const { isPremium } = useEntitlement();
  const formatError = useDomainErrorMessage();

  const [selectedTemplateId, setSelectedTemplateId] = useState<StarterTemplateId>('trading');
  const [checkedKeys, setCheckedKeys] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const quota = useMemo(() => getLedgerQuotaStatus(ledgers, 1, isPremium), [isPremium, ledgers]);
  const groupNameMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const activeTemplate = useMemo(
    () => STARTER_TEMPLATES.find((tpl) => tpl.id === selectedTemplateId) ?? STARTER_TEMPLATES[0],
    [selectedTemplateId]
  );

  const selectedItems = useMemo(() => {
    if (!activeTemplate) return [];
    return activeTemplate.ledgers.filter((item) => checkedKeys[item.key] ?? true);
  }, [activeTemplate, checkedKeys]);

  const handleApply = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    setApplying(true);
    try {
      const inputs = selectedItems.map((item) => ({
        name: item.name,
        groupId: item.groupId,
        openingBalancePaise: 0,
        openingBalanceSide: item.defaultSide,
      }));
      const created = await createLedgersBulk(dbName, inputs, { skipDuplicates: true });
      setStatusMsg(t('templates.appliedSuccess', { count: created.length }));
      await onApplied();
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="panel-stack">
      <div>
        <h2 className="section-title">{t('templates.heading')}</h2>
        <p className="page-subtitle">{t('templates.subheading')}</p>
      </div>

      {!isPremium && (
        <div className="warning-banner">
          {t('templates.limitWarning', { used: quota.used, limit: FREE_LEDGER_LIMIT })}
        </div>
      )}

      <div className="segmented-group" role="group" aria-label={t('templates.heading')}>
        {STARTER_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            className={`segment-btn${selectedTemplateId === tpl.id ? ' is-active' : ''}`}
            aria-pressed={selectedTemplateId === tpl.id}
            onClick={() => {
              setSelectedTemplateId(tpl.id);
              setStatusMsg(null);
              setErrorMsg(null);
            }}
          >
            {t(tpl.labelKey)}
          </button>
        ))}
      </div>

      {activeTemplate && (
        <div className="template-preview-box">
          <p className="modal-subtitle">{t(activeTemplate.descriptionKey)}</p>
          <div className="template-checklist">
            {activeTemplate.ledgers.map((item) => {
              const checked = checkedKeys[item.key] ?? true;
              return (
                <label key={item.key} className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      setCheckedKeys((prev) => ({ ...prev, [item.key]: e.target.checked }));
                    }}
                  />
                  <span>
                    {item.name}{' '}
                    <small className="ledger-alias">
                      ({groupNameMap.get(item.groupId) ?? item.groupId})
                    </small>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="error-banner" role="alert">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="placeholder-banner" role="status">
          {statusMsg}
        </div>
      )}

      <div>
        <button
          type="button"
          className="icon-btn is-primary"
          disabled={applying || selectedItems.length === 0}
          onClick={() => void handleApply()}
        >
          {t('templates.applyBtn', { count: selectedItems.length })}
        </button>
      </div>
    </div>
  );
}
