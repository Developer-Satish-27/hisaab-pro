import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart3, FolderKanban, Home, Plus, Settings, Wrench } from 'lucide-react';

interface MobileBottomNavProps {
  onNewVoucher: () => void;
}

const MOBILE_TABS = [
  { id: 'gateway', path: '/', labelKey: 'nav.gateway', icon: Home, end: true },
  { id: 'masters', path: '/masters', labelKey: 'nav.masters', icon: FolderKanban, end: false },
  { id: 'reports', path: '/reports', labelKey: 'nav.reports', icon: BarChart3, end: false },
  { id: 'utilities', path: '/utilities', labelKey: 'nav.utilities', icon: Wrench, end: false },
  { id: 'settings', path: '/settings', labelKey: 'nav.settings', icon: Settings, end: false },
] as const;

export function MobileBottomNav({ onNewVoucher }: MobileBottomNavProps) {
  const { t } = useTranslation();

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
      </nav>
    </>
  );
}
