import { useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  HardDrive,
  HelpCircle,
  Home,
  LayoutDashboard,
  Package,
  RefreshCw,
  Settings,
  UserMinus,
  Users,
  Wrench,
} from 'lucide-react';
import { CTRLBOOKS_NAV_ITEMS, GATEWAY_NAV_ITEMS } from '../navigation/routes';
import { useAppModeOptional } from '../../features/mode/useAppMode';
import { Badge } from '@/components/ui/badge';

const ICON_MAP: Record<string, typeof Home> = {
  dashboard: LayoutDashboard,
  team: Users,
  'company-bank': Building2,
  parties: Users,
  items: Package,
  bills: FileSpreadsheet,
  proforma: FileText,
  'parties-without-bills': AlertCircle,
  renewals: RefreshCw,
  'lost-parties': UserMinus,
  'backup-sync': HardDrive,
  gateway: Home,
  masters: FolderKanban,
  transactions: ArrowLeftRight,
  vouchers: BookOpen,
  reports: BarChart3,
  utilities: Wrench,
  companies: Building2,
  settings: Settings,
  help: HelpCircle,
};

export function DesktopSidebar() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const appMode = useAppModeOptional();
  const [showTallyMenu, setShowTallyMenu] = useState(false);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const visibleItems = showTallyMenu
    ? [...CTRLBOOKS_NAV_ITEMS, ...GATEWAY_NAV_ITEMS]
    : CTRLBOOKS_NAV_ITEMS;

  const isRouteActive = (path: string): boolean => {
    if (path === '/') {
      return location.pathname === '/';
    }
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = visibleItems.length;
    let nextIndex: number | null = null;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      nextIndex = (index + 1) % count;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      nextIndex = (index - 1 + count) % count;
    } else if (event.key === 'Home') {
      event.preventDefault();
      nextIndex = 0;
    } else if (event.key === 'End') {
      event.preventDefault();
      nextIndex = count - 1;
    }

    if (nextIndex !== null) {
      itemRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <aside className="gateway-sidebar" aria-label={t('nav.mainMenu')}>
      <div className="sidebar-brand">
        <div className="flex items-center justify-between gap-2">
          <p className="sidebar-brand-title">{t('app.name')}</p>
          <Badge
            variant="outline"
            className="border-emerald-400/35 bg-emerald-950/50 px-2 py-0.5 text-[0.65rem] text-emerald-100"
          >
            PWA
          </Badge>
        </div>
        <p className="sidebar-brand-sub">{t('app.tagline')}</p>
      </div>

      <div className="sidebar-section-label">{t('nav.mainMenu')}</div>

      <nav aria-label={t('nav.mainMenu')}>
        <ul className="gateway-menu-list" role="menu">
          {CTRLBOOKS_NAV_ITEMS.map((item, idx) => {
            const Icon = ICON_MAP[item.id] ?? Home;
            const active = isRouteActive(item.path);
            return (
              <li key={item.id} role="none">
                <button
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitem"
                  className={`gateway-menu-item${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => void navigate(item.path)}
                  onKeyDown={(e) => {
                    handleKeyDown(e, idx);
                  }}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{t(item.labelKey)}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-2 border-t border-white/15 px-2 pt-2">
          <button
            type="button"
            className="gateway-menu-item w-full justify-between text-xs opacity-90"
            onClick={() => {
              setShowTallyMenu((v) => !v);
            }}
            data-testid="sidebar-tally-toggle"
          >
            <span>{t('nav.accountingBooksGroup')}</span>
            {showTallyMenu ? (
              <ChevronDown size={15} aria-hidden="true" />
            ) : (
              <ChevronRight size={15} aria-hidden="true" />
            )}
          </button>

          {showTallyMenu && (
            <ul className="gateway-menu-list mt-1" role="menu">
              {GATEWAY_NAV_ITEMS.map((item, relIdx) => {
                const idx = CTRLBOOKS_NAV_ITEMS.length + relIdx;
                const Icon = ICON_MAP[item.id] ?? Home;
                const active = isRouteActive(item.path);
                return (
                  <li key={item.id} role="none">
                    <button
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      role="menuitem"
                      className={`gateway-menu-item${active ? ' is-active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => void navigate(item.path)}
                      onKeyDown={(e) => {
                        handleKeyDown(e, idx);
                      }}
                    >
                      <Icon size={17} aria-hidden="true" />
                      <span>{t(item.labelKey)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </nav>

      {appMode?.simpleModeEnabled && (
        <div className="px-2 pb-2">
          <button
            type="button"
            className="gateway-menu-item w-full"
            onClick={appMode.openModeChooser}
            data-testid="sidebar-change-mode-btn"
          >
            <ArrowLeftRight size={18} aria-hidden="true" />
            <span>{t('modeChooser.changeModeBtn')}</span>
          </button>
        </div>
      )}

      <div className="sidebar-keyboard-hint">{t('nav.keyboardHint')}</div>
    </aside>
  );
}
