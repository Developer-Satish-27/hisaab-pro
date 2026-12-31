export interface AppRouteItem {
  readonly id: string;
  readonly path: string;
  readonly labelKey: string;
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
