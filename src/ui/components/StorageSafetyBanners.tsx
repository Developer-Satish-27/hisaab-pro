import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Smartphone, X } from 'lucide-react';
import { getLastBackupMeta } from '../../data/repositories/backupRepository';
import { isIosSafariNotStandalone, shouldShowBackupReminder } from '../../security/storageSafety';
import { useCompany } from '../../features/company/useCompany';

export function StorageSafetyBanners() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { companies } = useCompany();

  const [showIosBanner, setShowIosBanner] = useState(false);
  const [showBackupReminder, setShowBackupReminder] = useState(false);

  useEffect(() => {
    setShowIosBanner(isIosSafariNotStandalone());
  }, []);

  useEffect(() => {
    let active = true;
    const earliest = companies[0]?.createdAt ?? null;
    void getLastBackupMeta().then((meta) => {
      if (!active) return;
      setShowBackupReminder(
        shouldShowBackupReminder({
          hasCompanies: companies.length > 0,
          lastBackupAtIso: meta?.lastBackupAtIso ?? null,
          companyCreatedAtIso: earliest,
          thresholdDays: 7,
        })
      );
    });
    return () => {
      active = false;
    };
  }, [companies]);

  if (!showIosBanner && !showBackupReminder) return null;

  return (
    <div
      className="no-print"
      style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}
    >
      {showIosBanner && (
        <div className="warning-banner" role="status" data-testid="ios-a2hs-banner">
          <div className="toolbar-row" style={{ width: '100%', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Smartphone size={16} aria-hidden="true" />
              <span>{t('security.storage.iosA2hsNotice')}</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setShowIosBanner(false);
              }}
              aria-label={t('common.back')}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {showBackupReminder && (
        <div className="warning-banner" role="status" data-testid="backup-overdue-banner">
          <div className="toolbar-row" style={{ width: '100%', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{t('security.storage.sevenDayBackupReminder')}</span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="icon-btn is-primary"
                onClick={() => void navigate('/utilities/backup')}
              >
                {t('security.backup.openBackupBtn')}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setShowBackupReminder(false);
                }}
                aria-label={t('common.back')}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
