import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import type { AuditLogRecord } from '../../accounting/types';

interface AuditLogModalProps {
  open: boolean;
  title: string;
  logs: readonly AuditLogRecord[];
  onClose: () => void;
}

export function AuditLogModal({ open, title, logs, onClose }: AuditLogModalProps) {
  const { t } = useTranslation();

  if (!open) return null;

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
        aria-labelledby="audit-modal-title"
        data-testid="audit-log-modal"
      >
        <div className="modal-header">
          <h2 id="audit-modal-title" className="modal-title">
            {title}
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

        {logs.length === 0 ? (
          <p className="modal-subtitle">{t('dayBook.auditEmpty')}</p>
        ) : (
          <div className="panel-stack">
            {logs.map((log) => (
              <div key={log.id} className="audit-entry-card">
                <div className="toolbar-row">
                  <span className="status-chip is-accent">{log.action}</span>
                  <small className="ledger-alias">{log.timestamp}</small>
                </div>
                <p style={{ margin: '6px 0' }}>{log.summary}</p>
                {log.beforeJson && (
                  <details>
                    <summary>Before JSON</summary>
                    <pre className="audit-json-pre">{log.beforeJson}</pre>
                  </details>
                )}
                {log.afterJson && (
                  <details>
                    <summary>After JSON</summary>
                    <pre className="audit-json-pre">{log.afterJson}</pre>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
