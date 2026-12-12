import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpenCheck,
  Boxes,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Landmark,
  PackageSearch,
  Percent,
  Receipt,
  Scale,
  TrendingUp,
  Wallet,
  Warehouse,
} from 'lucide-react';

export function ReportsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const reportCards = [
    {
      id: 'trial-balance',
      path: '/reports/trial-balance',
      titleKey: 'routes.reports.trialBalanceCardTitle',
      descKey: 'routes.reports.trialBalanceCardDesc',
      icon: Scale,
      testId: 'reports-trial-balance-link',
    },
    {
      id: 'profit-loss',
      path: '/reports/profit-loss',
      titleKey: 'routes.reports.profitLossCardTitle',
      descKey: 'routes.reports.profitLossCardDesc',
      icon: TrendingUp,
      testId: 'reports-profit-loss-link',
    },
    {
      id: 'balance-sheet',
      path: '/reports/balance-sheet',
      titleKey: 'routes.reports.balanceSheetCardTitle',
      descKey: 'routes.reports.balanceSheetCardDesc',
      icon: Scale,
      testId: 'reports-balance-sheet-link',
    },
    {
      id: 'group-summary',
      path: '/reports/group-summary',
      titleKey: 'routes.reports.groupSummaryCardTitle',
      descKey: 'routes.reports.groupSummaryCardDesc',
      icon: FolderTree,
      testId: 'reports-group-summary-link',
    },
    {
      id: 'cash-book',
      path: '/reports/cash-book',
      titleKey: 'routes.reports.cashBookCardTitle',
      descKey: 'routes.reports.cashBookCardDesc',
      icon: Wallet,
      testId: 'reports-cash-book-link',
    },
    {
      id: 'bank-book',
      path: '/reports/bank-book',
      titleKey: 'routes.reports.bankBookCardTitle',
      descKey: 'routes.reports.bankBookCardDesc',
      icon: Landmark,
      testId: 'reports-bank-book-link',
    },
    {
      id: 'receivables',
      path: '/reports/receivables',
      titleKey: 'financialReports.receivables.title',
      descKey: 'financialReports.receivables.subtitle',
      icon: ArrowDownLeft,
      testId: 'reports-receivables-link',
    },
    {
      id: 'payables',
      path: '/reports/payables',
      titleKey: 'financialReports.payables.title',
      descKey: 'financialReports.payables.subtitle',
      icon: ArrowUpRight,
      testId: 'reports-payables-link',
    },
    {
      id: 'party-statement',
      path: '/reports/party-statement',
      titleKey: 'partyStatement.title',
      descKey: 'partyStatement.subtitle',
      icon: FileText,
      testId: 'reports-party-statement-link',
    },
    {
      id: 'bank-reconciliation',
      path: '/reports/bank-reconciliation',
      titleKey: 'brs.title',
      descKey: 'brs.subtitle',
      icon: FileCheck2,
      testId: 'reports-brs-link',
    },
    {
      id: 'day-book',
      path: '/reports/day-book',
      titleKey: 'routes.reports.dayBookCardTitle',
      descKey: 'routes.reports.dayBookCardDesc',
      icon: BookOpenCheck,
      testId: 'reports-daybook-link',
    },
    {
      id: 'ledger-vouchers',
      path: '/reports/ledger-vouchers',
      titleKey: 'routes.reports.ledgerVouchersCardTitle',
      descKey: 'routes.reports.ledgerVouchersCardDesc',
      icon: FileSpreadsheet,
      testId: 'reports-ledger-vouchers-link',
    },
    {
      id: 'stock-summary',
      path: '/reports/stock-summary',
      titleKey: 'inventory.reports.stockSummaryTitle',
      descKey: 'inventory.reports.stockSummarySubtitle',
      icon: Boxes,
      testId: 'reports-stock-summary-link',
    },
    {
      id: 'stock-item-ledger',
      path: '/reports/stock-item',
      titleKey: 'inventory.reports.itemLedgerTitle',
      descKey: 'inventory.reports.itemLedgerSubtitle',
      icon: PackageSearch,
      testId: 'reports-stock-item-link',
    },
    {
      id: 'godown-stock',
      path: '/reports/godowns',
      titleKey: 'inventory.reports.godownTitle',
      descKey: 'inventory.reports.godownSubtitle',
      icon: Warehouse,
      testId: 'reports-godown-stock-link',
    },
    {
      id: 'gst-summary',
      path: '/reports/gst-summary',
      titleKey: 'tax.reports.gstSummaryTitle',
      descKey: 'tax.reports.gstSummarySubtitle',
      icon: Percent,
      testId: 'reports-gst-summary-link',
    },
    {
      id: 'gstr-1',
      path: '/reports/gstr-1',
      titleKey: 'tax.reports.gstr1Title',
      descKey: 'tax.reports.gstr1Subtitle',
      icon: FileSpreadsheet,
      testId: 'reports-gstr1-link',
    },
    {
      id: 'gstr-3b',
      path: '/reports/gstr-3b',
      titleKey: 'tax.reports.gstr3bTitle',
      descKey: 'tax.reports.gstr3bSubtitle',
      icon: FileCheck2,
      testId: 'reports-gstr3b-link',
    },
    {
      id: 'tds-reports',
      path: '/reports/tds',
      titleKey: 'tax.reports.tdsTitle',
      descKey: 'tax.reports.tdsSubtitle',
      icon: Receipt,
      testId: 'reports-tds-link',
    },
  ] as const;

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('routes.reports.title')}</h1>
          <p className="page-subtitle">{t('routes.reports.subtitle')}</p>
        </div>
      </div>

      <div className="card-grid">
        {reportCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              className="quick-tile"
              onClick={() => void navigate(card.path)}
              data-testid={card.testId}
            >
              <span>
                <Icon
                  size={18}
                  aria-hidden="true"
                  style={{ marginRight: 8, verticalAlign: 'middle' }}
                />
                <strong>{t(card.titleKey)}</strong>
                <br />
                <small className="ledger-alias">{t(card.descKey)}</small>
              </span>
            </button>
          );
        })}
      </div>

      <div className="placeholder-banner" style={{ marginTop: 18 }}>
        <strong>{t('routes.reports.comingSoonTitle')}:</strong> {t('routes.reports.comingSoonDesc')}
      </div>
    </div>
  );
}
