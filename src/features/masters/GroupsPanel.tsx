import { useMemo, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import { buildGroupTree, type GroupTreeNode } from '../../accounting/groups';
import { normalSideForNature, type GroupRecord } from '../../accounting/types';
import { createGroup, deleteGroup, updateGroup } from '../../data/repositories';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';

interface GroupsPanelProps {
  dbName: string;
  groups: readonly GroupRecord[];
  onChanged: () => Promise<void>;
}

export function GroupsPanel({ dbName, groups, onChanged }: GroupsPanelProps) {
  const { t } = useTranslation();
  const formatError = useDomainErrorMessage();

  const tree = useMemo(() => buildGroupTree(groups), [groups]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<GroupRecord | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState(groups[0]?.id ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const reservedCount = useMemo(() => groups.filter((g) => g.isReserved).length, [groups]);
  const customCount = groups.length - reservedCount;

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => a.name.localeCompare(b.name)),
    [groups]
  );

  const selectedParent = sortedGroups.find((g) => g.id === parentId);

  const openCreate = () => {
    setEditingGroup(null);
    setName('');
    setParentId(sortedGroups[0]?.id ?? '');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (group: GroupRecord) => {
    setEditingGroup(group);
    setName(group.name);
    setParentId(group.parentId ?? sortedGroups[0]?.id ?? '');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (editingGroup) {
        await updateGroup(dbName, editingGroup.id, { name, parentId });
      } else {
        await createGroup(dbName, { name, parentId });
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (group: GroupRecord) => {
    setActionError(null);
    try {
      await deleteGroup(dbName, group.id);
      await onChanged();
    } catch (err) {
      setActionError(formatError(err));
    }
  };

  const expandAll = () => {
    setCollapsed({});
  };

  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    for (const g of groups) {
      next[g.id] = true;
    }
    setCollapsed(next);
  };

  const renderNode = (node: GroupTreeNode) => {
    const { group, children, depth } = node;
    const hasChildren = children.length > 0;
    const isCollapsed = Boolean(collapsed[group.id]);

    return (
      <div key={group.id} className="tree-branch">
        <div
          className="tree-node-row"
          style={{ paddingLeft: `${String(12 + depth * 22)}px` }}
          data-testid={`group-row-${group.name}`}
        >
          <div className="tree-node-left">
            {hasChildren ? (
              <button
                type="button"
                className="tree-toggle-btn"
                onClick={() => {
                  setCollapsed((prev) => ({ ...prev, [group.id]: !prev[group.id] }));
                }}
                aria-label={group.name}
                aria-expanded={!isCollapsed}
              >
                {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
              </button>
            ) : (
              <span className="tree-toggle-spacer" />
            )}

            <span className="tree-node-name">{group.name}</span>

            <span className={`status-chip ${group.isReserved ? 'is-muted' : 'is-accent'}`}>
              {group.isReserved ? t('groups.reservedBadge') : t('groups.customBadge')}
            </span>
            <span className="status-chip">{t(`groups.natures.${group.nature}`)}</span>
            {group.affectsGrossProfit && (
              <span className="status-chip is-gold">{t('groups.grossProfitBadge')}</span>
            )}
          </div>

          <div className="tree-node-actions">
            {group.isReserved ? (
              <span className="reserved-lock" title={t('groups.reservedBadge')}>
                <Lock size={15} aria-hidden="true" />
              </span>
            ) : (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    openEdit(group);
                  }}
                  aria-label={`${t('groups.editBtn')} ${group.name}`}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn is-danger"
                  onClick={() => void handleDelete(group)}
                  aria-label={`${t('groups.deleteBtn')} ${group.name}`}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>

        {hasChildren && !isCollapsed && children.map((child) => renderNode(child))}
      </div>
    );
  };

  return (
    <div className="panel-stack">
      <div className="toolbar-row">
        <div className="toolbar-info">
          <span>
            {t('groups.countSummary', {
              total: groups.length,
              reserved: reservedCount,
              custom: customCount,
            })}
          </span>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="icon-btn" onClick={expandAll}>
            {t('groups.expandAll')}
          </button>
          <button type="button" className="icon-btn" onClick={collapseAll}>
            {t('groups.collapseAll')}
          </button>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={openCreate}
            data-testid="create-group-btn"
          >
            <Plus size={16} aria-hidden="true" />
            <span>{t('groups.createBtn')}</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="error-banner" role="alert">
          {actionError}
        </div>
      )}

      <div className="group-tree-box" data-testid="group-tree">
        {tree.map((node) => renderNode(node))}
      </div>

      {modalOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="group-form-title"
            data-testid="group-form-modal"
          >
            <div className="modal-header">
              <h2 id="group-form-title" className="modal-title">
                {editingGroup ? t('groups.form.editTitle') : t('groups.form.createTitle')}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setModalOpen(false);
                }}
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

              <label className="form-field">
                <span>{t('groups.form.nameLabel')}</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                  }}
                  data-testid="group-name-input"
                />
              </label>

              <label className="form-field">
                <span>{t('groups.form.parentLabel')}</span>
                <select
                  required
                  value={parentId}
                  onChange={(e) => {
                    setParentId(e.target.value);
                  }}
                  data-testid="group-parent-select"
                >
                  {sortedGroups
                    .filter((g) => g.id !== editingGroup?.id)
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.nature})
                      </option>
                    ))}
                </select>
              </label>

              {selectedParent && (
                <div className="placeholder-banner">
                  {t('groups.form.inheritedNature', {
                    nature: t(`groups.natures.${selectedParent.nature}`),
                    side: normalSideForNature(selectedParent.nature),
                  })}
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setModalOpen(false);
                  }}
                >
                  {t('groups.form.cancel')}
                </button>
                <button
                  type="submit"
                  className="icon-btn is-primary"
                  disabled={submitting}
                  data-testid="group-save-btn"
                >
                  {t('groups.form.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
