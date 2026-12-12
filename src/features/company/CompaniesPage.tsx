import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Download, Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import type { CompanyRecord } from '../../accounting/types';
import { formatDisplayDate } from '../../core/dates';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useCompany } from './useCompany';

function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function CompaniesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const formatError = useDomainErrorMessage();
  const {
    companies,
    activeCompany,
    loading,
    openWizard,
    switchCompany,
    removeCompany,
    exportBackupJson,
    refreshCompanies,
  } = useCompany();

  const [deleteTarget, setDeleteTarget] = useState<CompanyRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [seedingDemo, setSeedingDemo] = useState(false);

  const handleTryDemoCompany = async () => {
    if (seedingDemo) return;
    setSeedingDemo(true);
    setErrorMsg(null);
    try {
      const { seedSampleDemoCompany } = await import('../../data/repositories/sampleCompanySeeder');
      await seedSampleDemoCompany();
      await refreshCompanies();
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleBackupDownload = async (company: CompanyRecord) => {
    setErrorMsg(null);
    try {
      const json = await exportBackupJson(company.id);
      const safeName = company.nameKey.replace(/[^a-z0-9]+/g, '-');
      triggerJsonDownload(`hisaabpro-${safeName}-backup.json`, json);
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setErrorMsg(null);
    try {
      await removeCompany(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('routes.companies.title')}</h1>
          <p className="page-subtitle">{t('routes.companies.subtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => void navigate('/utilities/backup')}
            data-testid="companies-open-backup-btn"
          >
            <ShieldCheck size={18} aria-hidden="true" />
            <span>{t('security.backup.openBackupBtn')}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={seedingDemo}
            onClick={() => void handleTryDemoCompany()}
            data-testid="companies-try-demo-btn"
          >
            <Sparkles size={18} aria-hidden="true" />
            <span>{t('onboarding.tryDemoBtn')}</span>
          </button>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={openWizard}
            data-testid="create-company-btn"
          >
            <Plus size={18} aria-hidden="true" />
            <span>{t('routes.companies.createBtn')}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="error-banner" role="alert">
          {errorMsg}
        </div>
      )}

      {!loading && companies.length === 0 ? (
        <div className="placeholder-banner">{t('routes.companies.empty')}</div>
      ) : (
        <div className="company-list" data-testid="companies-list">
          {companies.map((company) => {
            const isActive = activeCompany?.id === company.id;
            return (
              <article
                key={company.id}
                className={`company-card${isActive ? ' is-active' : ''}`}
                data-testid={`company-card-${company.id}`}
              >
                <div className="company-card-main">
                  <div className="company-card-title-row">
                    <Building2 size={18} aria-hidden="true" />
                    <h2 className="company-card-title">{company.name}</h2>
                    {isActive && (
                      <span className="status-chip is-accent">
                        {t('routes.companies.activeBadge')}
                      </span>
                    )}
                  </div>
                  <p className="company-card-meta">
                    {company.state}
                    {company.gstin ? ` • GSTIN: ${company.gstin}` : ''} •{' '}
                    {t('routes.companies.fyLabel', {
                      date: formatDisplayDate(company.fyStartIso),
                    })}{' '}
                    •{' '}
                    {t('routes.companies.booksLabel', {
                      date: formatDisplayDate(company.booksBeginIso),
                    })}
                  </p>
                </div>

                <div className="company-card-actions">
                  {!isActive && (
                    <button
                      type="button"
                      className="icon-btn is-primary"
                      onClick={() => {
                        void switchCompany(company.id).then(() => navigate('/masters'));
                      }}
                    >
                      {t('routes.companies.switchBtn')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void handleBackupDownload(company)}
                  >
                    <Download size={16} aria-hidden="true" />
                    <span>{t('routes.companies.backupBtn')}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn is-danger"
                    onClick={() => {
                      setDeleteTarget(company);
                    }}
                    aria-label={`${t('routes.companies.deleteBtn')} ${company.name}`}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {deleteTarget && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteTarget(null);
          }}
        >
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-company-title"
          >
            <h2 id="delete-company-title" className="modal-title">
              {t('routes.companies.deleteConfirmTitle', { name: deleteTarget.name })}
            </h2>
            <p className="modal-subtitle">
              {t('routes.companies.deleteConfirmBody', { dbName: deleteTarget.dbName })}
            </p>
            <div className="modal-actions" style={{ marginTop: 18 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => void handleBackupDownload(deleteTarget)}
              >
                <Download size={16} aria-hidden="true" />
                <span>{t('routes.companies.backupBtn')}</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setDeleteTarget(null);
                }}
              >
                {t('routes.companies.cancelAction')}
              </button>
              <button
                type="button"
                className="icon-btn is-danger"
                onClick={() => void handleConfirmDelete()}
                data-testid="confirm-delete-company-btn"
              >
                {t('routes.companies.deleteConfirmAction')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
