import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  FileSpreadsheet,
  HardDrive,
  LayoutDashboard,
  Menu,
  Package,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { CTRLBOOKS_NAV_ITEMS, GATEWAY_NAV_ITEMS } from '../navigation/routes';

interface MobileBottomNavProps {
  onNewVoucher: () => void;
}

const MOBILE_TABS = [
  { id: 'dashboard', path: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { id: 'parties', path: '/parties', labelKey: 'nav.allParties', icon: Users, end: false },
  { id: 'items', path: '/items', labelKey: 'nav.itemsInventory', icon: Package, end: false },
  { id: 'bills', path: '/bills', labelKey: 'nav.allBills', icon: FileSpreadsheet, end: false },
] as const;

export function MobileBottomNav({ onNewVoucher }: MobileBottomNavProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="mobile-fab transition-transform active:scale-95"
        onClick={onNewVoucher}
        aria-label={t('nav.newVoucher')}
        data-testid="mobile-new-voucher-fab"
      >
        <Plus size={26} aria-hidden="true" />
      </button>

      <nav
        className="mobile-bottom-nav backdrop-blur-md"
        aria-label={t('nav.mobileNav')}
        data-testid="mobile-bottom-nav"
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.id}
              to={tab.path}
              end={tab.end}
              className={({ isActive }) => `mobile-nav-item${isActive ? ' is-active' : ''}`}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{t(tab.labelKey)}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          className={`mobile-nav-item${moreOpen ? ' is-active' : ''}`}
          onClick={() => {
            setMoreOpen((v) => !v);
          }}
          data-testid="mobile-more-menu-btn"
        >
          <Menu size={18} aria-hidden="true" />
          <span>{t('nav.moreMenu')}</span>
        </button>
      </nav>

      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[82vh] overflow-y-auto rounded-t-2xl border-t border-border bg-card p-4 pb-8 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold">{t('nav.mainMenu')}</h2>
              <button
                type="button"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border"
                onClick={() => {
                  setMoreOpen(false);
                }}
                aria-label="Close Menu"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {CTRLBOOKS_NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left text-xs font-semibold"
                  onClick={() => {
                    setMoreOpen(false);
                    void navigate(item.path);
                  }}
                >
                  {item.id === 'company-bank' ? (
                    <Building2 size={15} aria-hidden="true" />
                  ) : item.id === 'backup-sync' ? (
                    <HardDrive size={15} aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet size={15} aria-hidden="true" />
                  )}
                  <span className="truncate">{t(item.labelKey)}</span>
                </button>
              ))}
            </div>

            <p className="mt-4 mb-2 text-xs font-semibold text-muted-foreground">
              {t('nav.accountingBooksGroup')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {GATEWAY_NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="flex min-h-[44px] items-center rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-left text-xs font-medium"
                  onClick={() => {
                    setMoreOpen(false);
                    void navigate(item.path);
                  }}
                >
                  <span className="truncate">{t(item.labelKey)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
