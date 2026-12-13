import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Download, Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import type { CompanyRecord } from '../../accounting/types';
import { formatDisplayDate } from '../../core/dates';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useCompany } from './useCompany';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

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
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] px-3"
            onClick={() => void navigate('/utilities/backup')}
            data-testid="companies-open-backup-btn"
          >
            <ShieldCheck size={18} aria-hidden="true" />
            <span>{t('security.backup.openBackupBtn')}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] px-3"
            disabled={seedingDemo}
            onClick={() => void handleTryDemoCompany()}
            data-testid="companies-try-demo-btn"
          >
            <Sparkles size={18} aria-hidden="true" />
            <span>{t('onboarding.tryDemoBtn')}</span>
          </Button>
          <Button
            type="button"
            variant="default"
            className="min-h-[44px] px-4"
            onClick={openWizard}
            data-testid="create-company-btn"
          >
            <Plus size={18} aria-hidden="true" />
            <span>{t('routes.companies.createBtn')}</span>
          </Button>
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
              <Card
                key={company.id}
                className={`border py-0 transition-colors${isActive ? ' border-primary bg-secondary/60' : ' border-border bg-card'}`}
                data-testid={`company-card-${company.id}`}
              >
                <CardContent className="company-card border-0 bg-transparent p-3.5 sm:p-4">
                  <div className="company-card-main min-w-0">
                    <div className="company-card-title-row flex-wrap">
                      <Building2 size={18} className="shrink-0 text-primary" aria-hidden="true" />
                      <h2 className="company-card-title">{company.name}</h2>
                      {isActive && (
                        <Badge variant="default" className="text-xs">
                          {t('routes.companies.activeBadge')}
                        </Badge>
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
                      <Button
                        type="button"
                        variant="default"
                        className="min-h-[44px] px-3"
                        onClick={() => {
                          void switchCompany(company.id).then(() => navigate('/masters'));
                        }}
                      >
                        {t('routes.companies.switchBtn')}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px] px-3"
                      onClick={() => void handleBackupDownload(company)}
                    >
                      <Download size={16} aria-hidden="true" />
                      <span>{t('routes.companies.backupBtn')}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      className="min-h-[44px] min-w-[44px] px-3"
                      onClick={() => {
                        setDeleteTarget(company);
                      }}
                      aria-label={`${t('routes.companies.deleteBtn')} ${company.name}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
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
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3"
                onClick={() => void handleBackupDownload(deleteTarget)}
              >
                <Download size={16} aria-hidden="true" />
                <span>{t('routes.companies.backupBtn')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3"
                onClick={() => {
                  setDeleteTarget(null);
                }}
              >
                {t('routes.companies.cancelAction')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-[44px] px-4"
                onClick={() => void handleConfirmDelete()}
                data-testid="confirm-delete-company-btn"
              >
                {t('routes.companies.deleteConfirmAction')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
