import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { VOUCHER_ROUTES } from '../../ui/navigation/routes';

export function TransactionsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('routes.transactions.title')}</h1>
          <p className="page-subtitle">{t('routes.transactions.subtitle')}</p>
        </div>
        <button
          type="button"
          className="icon-btn is-primary"
          onClick={() => void navigate('/reports/day-book')}
        >
          {t('routes.transactions.openDayBook')}
        </button>
      </div>

      <div className="card-grid">
        {VOUCHER_ROUTES.map((v) => (
          <button
            key={v.slug}
            type="button"
            className="quick-tile"
            onClick={() => void navigate(v.path)}
          >
            <span>{t(v.labelKey)}</span>
            <kbd className="kbd-badge">{v.defaultKey}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}
