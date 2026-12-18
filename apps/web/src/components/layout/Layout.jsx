// components/layout/Layout.jsx
import { useEffect, useId, useState } from 'react';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ClipboardList,
  ShoppingCart,
  Boxes,
  Settings,
  FileArchive,
  ChevronDown,
  BookOpen,
} from 'lucide-react';
import { FdmPrinter, FilamentSpool } from '../ui/DomainIcons';
import { useTranslation } from 'react-i18next';
import { useFeatures } from '../../contexts/featureState';
import { navigationContributions } from '../../modules';
import { getDesktopApp } from '../../platform/runtime';

import { useSoftwareUpdates } from '../../platform/updateState';

function Layout() {
  const { t } = useTranslation();
  const { features, loading: featuresLoading } = useFeatures();
  const [version, setVersion] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const navId = useId();

  useEffect(() => {
    let active = true;
    const getVersion = getDesktopApp()?.GetVersion;
    if (getVersion) {
      getVersion().then((value) => {
        if (active) setVersion(value);
      }).catch(() => {
        // The version is optional if the desktop bridge is unavailable.
      });
    }
    return () => { active = false; };
  }, []);

  const update = useSoftwareUpdates()?.status;
  const location = useLocation();
  const showUpdate = update?.preferences?.mode !== 'manual' &&
    ['available', 'verified', 'cached', 'recovery', 'success'].includes(update?.phase) &&
    !(location.pathname === '/settings' && new URLSearchParams(location.search).get('section') === 'updates');

  const navigation = [
    { name: t('nav.dashboard'), href: '/dashboard', icon: LayoutDashboard },
    { name: t('nav.printJobs'), href: '/print-jobs', icon: ClipboardList },
    { name: t('nav.printers'), href: '/printers', icon: FdmPrinter },
    { name: t('nav.models'), href: '/models', icon: Boxes },
    { name: t('nav.inventory'), href: '/inventory', icon: Package },
    { name: t('nav.filaments'), href: '/filaments', icon: FilamentSpool },
    { name: t('nav.purchases'), href: '/purchases', icon: ShoppingCart },
    { name: t('nav.reports'), href: '/reports', icon: FileArchive },
    ...(!featuresLoading ? navigationContributions(features, t) : []),
    { name: t('nav.settings'), href: '/settings', icon: Settings },
    { name: t('help.title'), href: '/help', icon: BookOpen },
  ];

  return (
    <div className="app-shell flex h-screen">
      {/* Sidebar Navigation */}
      <aside className="app-sidebar app-sidebar-compact w-64 shrink-0 border-r">
        <div className="app-sidebar-brand border-b">
          <div className="app-compact-brand">
            <span className="app-compact-title">Maker Track Studio</span>
            <button type="button" className="app-nav-toggle" aria-controls={navId} aria-expanded={expanded}
              onClick={() => setExpanded(value => !value)}>
              {t('nav.sections')} <ChevronDown size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="app-sidebar-logo-viewport">
            <img
              src="/MakerTrackerStudio-MiniLogoHorizontal.png"
              alt="Maker Track Studio"
              className="app-sidebar-logo"
            />
          </div>
          <p className="app-sidebar-tagline text-xs tracking-[0.22em] uppercase ui-text-muted">{t('nav.tagline')}</p>
          {version && <p className="app-sidebar-version">v{version}</p>}
        </div>
        <nav id={navId} className="app-sidebar-nav" aria-label={t('nav.primary')} data-expanded={expanded}
          onFocus={event => {
            const nav = event.currentTarget;
            if (nav.scrollWidth > nav.clientWidth) event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }}>
          {navigation.map((item) => (
            <NavLink
              key={item.href}
              to={item.href}
              className={({ isActive }) =>
                `app-nav-item flex h-11 items-center rounded-md px-3 text-sm font-medium transition-colors duration-200 ${
                  isActive
                    ? 'app-nav-active border'
                    : 'app-nav-link ui-text-muted border border-transparent'
                }`
              }
            >
              <item.icon className="mr-3 h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{item.name}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1 flex flex-col overflow-hidden">
        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-8 lg:p-10">
          {showUpdate && <NavLink className="mb-4 block rounded-md border ui-border-default p-3 text-sm ui-text-primary-action" to="/settings?section=updates">{t('updates.title')} · {t('updates.phases.' + update.phase)} {update.latest}</NavLink>}
          <Outlet /> {/* This is where your page components render */}
        </main>
      </div>
    </div>
  );
}

export default Layout;
