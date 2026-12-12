import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileSpreadsheet, ShieldCheck } from 'lucide-react';
import { buildTrialBalance } from '../../accounting/reports/trialBalance';
import { seedDemoVouchers50k } from '../../data/repositories/demoSeeder';
import { useCompany } from '../company/useCompany';

export function UtilitiesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeCompany } = useCompany();
  const [running, setRunning] = useState(false);
  const [progressCount, setProgressCount] = useState(0);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const handleSeed50k = async () => {
    if (!activeCompany || running) return;
    setRunning(true);
    setProgressCount(0);
    setResultMsg(null);
    try {
      const seeded = await seedDemoVouchers50k(activeCompany.dbName, 50_000, setProgressCount);
      const t0 = performance.now();
      buildTrialBalance(
        {
          groups: seeded.groups,
          ledgers: seeded.ledgers,
          vouchers: seeded.vouchers,
          entries: seeded.entries,
        },
        {
          fromDateIso: seeded.fyStartIso,
          toDateIso: seeded.fyEndIso,
          booksBeginIso: activeCompany.booksBeginIso,
        }
      );
      const tbMs = Math.round(performance.now() - t0);
      setResultMsg(
        t('routes.utilities.devSeedDone', {
          seedMs: seeded.elapsedMs,
          tbMs,
        })
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('routes.utilities.title')}</h1>
          <p className="page-subtitle">{t('routes.utilities.subtitle')}</p>
        </div>
      </div>

      <div className="settings-stack">
        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('importExport.title')}</h2>
            <p>{t('importExport.subtitle')}</p>
          </div>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={() => void navigate('/utilities/import-export')}
            data-testid="utilities-open-import-btn"
          >
            <FileSpreadsheet size={16} aria-hidden="true" />
            <span>{t('importExport.openWizardBtn')}</span>
          </button>
        </section>

        <section className="settings-row">
          <div className="settings-row-info">
            <h2>{t('security.backup.pageTitle')}</h2>
            <p>{t('security.backup.pageSubtitle')}</p>
          </div>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={() => void navigate('/utilities/backup')}
            data-testid="utilities-open-backup-btn"
          >
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{t('security.backup.openBackupBtn')}</span>
          </button>
        </section>

        {import.meta.env.DEV && activeCompany ? (
          <div className="settings-row">
            <div className="settings-row-info">
              <h2>{t('routes.utilities.devSeedTitle')}</h2>
              <p>{t('routes.utilities.devSeedDesc')}</p>
              {running && <p>{t('routes.utilities.devSeedRunning', { count: progressCount })}</p>}
              {resultMsg && <p>{resultMsg}</p>}
            </div>
            <button
              type="button"
              className="icon-btn is-primary"
              disabled={running}
              onClick={() => void handleSeed50k()}
            >
              {t('routes.utilities.devSeedBtn')}
            </button>
          </div>
        ) : (
          <div className="placeholder-banner">{t('routes.utilities.prodNotice')}</div>
        )}
      </div>
    </div>
  );
}
