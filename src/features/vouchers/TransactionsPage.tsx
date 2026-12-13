import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { VOUCHER_ROUTES } from '../../ui/navigation/routes';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function TransactionsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="page-card space-y-5">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('routes.transactions.title')}</h1>
          <p className="page-subtitle">{t('routes.transactions.subtitle')}</p>
        </div>
        <Button
          type="button"
          variant="default"
          className="min-h-[44px] px-4"
          onClick={() => void navigate('/reports/day-book')}
        >
          {t('routes.transactions.openDayBook')}
        </Button>
      </div>

      <div className="card-grid">
        {VOUCHER_ROUTES.map((v) => (
          <button
            key={v.slug}
            type="button"
            className="quick-tile"
            onClick={() => void navigate(v.path)}
          >
            <span className="truncate">{t(v.labelKey)}</span>
            <Badge variant="outline" className="kbd-badge shrink-0">
              {v.defaultKey}
            </Badge>
          </button>
        ))}
      </div>
    </div>
  );
}
