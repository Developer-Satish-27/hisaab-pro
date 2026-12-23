import type { ShortcutActionId } from '../shortcuts';

export interface AppRouteItem {
  readonly id: string;
  readonly path: string;
  readonly labelKey: string;
  readonly shortcutId?: ShortcutActionId;
}

export const CTRLBOOKS_NAV_ITEMS: readonly AppRouteItem[] = [
  { id: 'dashboard', path: '/', labelKey: 'nav.dashboard' },
  { id: 'team', path: '/team', labelKey: 'nav.teamMembers' },
  { id: 'company-bank', path: '/company-bank', labelKey: 'nav.companyBank' },
  { id: 'parties', path: '/parties', labelKey: 'nav.allParties' },
  { id: 'items', path: '/items', labelKey: 'nav.itemsInventory' },
  { id: 'bills', path: '/bills', labelKey: 'nav.allBills' },
  { id: 'proforma', path: '/proforma', labelKey: 'nav.proforma' },
  {
    id: 'parties-without-bills',
    path: '/parties-without-bills',
    labelKey: 'nav.partiesWithoutBills',
  },
  { id: 'renewals', path: '/renewals', labelKey: 'nav.upcomingRenewal' },
  { id: 'lost-parties', path: '/lost-parties', labelKey: 'nav.lostParty' },
  { id: 'backup-sync', path: '/utilities/backup', labelKey: 'nav.backupSync' },
  { id: 'settings', path: '/settings', labelKey: 'nav.settings' },
];

export const GATEWAY_NAV_ITEMS: readonly AppRouteItem[] = [
  { id: 'gateway', path: '/accounting-gateway', labelKey: 'nav.gateway' },
  { id: 'masters', path: '/masters', labelKey: 'nav.masters' },
  { id: 'transactions', path: '/transactions', labelKey: 'nav.transactions' },
  { id: 'vouchers', path: '/vouchers', labelKey: 'nav.vouchers' },
  { id: 'reports', path: '/reports', labelKey: 'nav.reports' },
  { id: 'utilities', path: '/utilities', labelKey: 'nav.utilities' },
  { id: 'companies', path: '/companies', labelKey: 'nav.companies' },
  { id: 'help', path: '/help', labelKey: 'nav.help' },
];

export interface VoucherRouteItem {
  readonly slug: string;
  readonly path: string;
  readonly labelKey: string;
  readonly shortcutId: ShortcutActionId;
  readonly defaultKey: string;
}

export const VOUCHER_ROUTES: readonly VoucherRouteItem[] = [
  {
    slug: 'contra',
    path: '/vouchers/contra',
    labelKey: 'routes.vouchers.types.contra',
    shortcutId: 'voucher.contra',
    defaultKey: 'F4',
  },
  {
    slug: 'payment',
    path: '/vouchers/payment',
    labelKey: 'routes.vouchers.types.payment',
    shortcutId: 'voucher.payment',
    defaultKey: 'F5',
  },
  {
    slug: 'receipt',
    path: '/vouchers/receipt',
    labelKey: 'routes.vouchers.types.receipt',
    shortcutId: 'voucher.receipt',
    defaultKey: 'F6',
  },
  {
    slug: 'journal',
    path: '/vouchers/journal',
    labelKey: 'routes.vouchers.types.journal',
    shortcutId: 'voucher.journal',
    defaultKey: 'F7',
  },
  {
    slug: 'sales',
    path: '/vouchers/sales',
    labelKey: 'routes.vouchers.types.sales',
    shortcutId: 'voucher.sales',
    defaultKey: 'F8',
  },
  {
    slug: 'purchase',
    path: '/vouchers/purchase',
    labelKey: 'routes.vouchers.types.purchase',
    shortcutId: 'voucher.purchase',
    defaultKey: 'F9',
  },
  {
    slug: 'credit-note',
    path: '/vouchers/credit-note',
    labelKey: 'routes.vouchers.types.creditNote',
    shortcutId: 'voucher.creditNote',
    defaultKey: 'Ctrl+F8',
  },
  {
    slug: 'debit-note',
    path: '/vouchers/debit-note',
    labelKey: 'routes.vouchers.types.debitNote',
    shortcutId: 'voucher.debitNote',
    defaultKey: 'Ctrl+F9',
  },
  {
    slug: 'stock-journal',
    path: '/vouchers/stock-journal',
    labelKey: 'routes.vouchers.types.stockJournal',
    shortcutId: 'voucher.stockJournal',
    defaultKey: 'Alt+F7',
  },
];
