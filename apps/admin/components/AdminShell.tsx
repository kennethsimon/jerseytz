'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Bell,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { callStaffApi, setAdminLoggedOutMarker } from '../lib/auth/browser-client';
import { navigation } from '../lib/navigation';
import type { PreviewAccess } from '../lib/access';
import type { AdminNotificationItem } from '../lib/settings/notifications';
import { canAccessRoute, type GranularPermission } from '../lib/settings/permissions';
import { AccessDeniedView, PermissionProvider } from './settings/PermissionContext';

const preferenceKey = 'jerseytz-admin-sidebar-collapsed-v1';
const preferenceEvent = 'jerseytz-admin-sidebar';

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(preferenceEvent, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(preferenceEvent, callback);
  };
}

function readPreference() {
  try {
    return localStorage.getItem(preferenceKey) === 'true';
  } catch {
    return false;
  }
}

function findActiveNavHref(path: string): string | undefined {
  let best: string | undefined;
  for (const group of navigation) {
    for (const item of group.items) {
      if (!item.href) continue;
      const matches =
        item.href === '/admin'
          ? path === '/admin'
          : path === item.href || path.startsWith(item.href + '/');
      if (matches && (!best || item.href.length > best.length)) {
        best = item.href;
      }
    }
  }
  return best;
}

const SEARCH_SHORTCUTS: readonly { title: string; subtitle: string; href: string }[] = [
  { title: 'Overview', subtitle: 'Workspace · Store performance summary', href: '/admin' },
  { title: 'Orders', subtitle: 'Workspace · Customer orders & fulfillment', href: '/admin/orders' },
  {
    title: 'Products',
    subtitle: 'Catalogue · Football jerseys & variants',
    href: '/admin/products',
  },
  {
    title: 'Inventory',
    subtitle: 'Workspace · Stock balances, adjustments & counts',
    href: '/admin/inventory',
  },
  {
    title: 'Customers',
    subtitle: 'Workspace · Customer profiles & segments',
    href: '/admin/customers',
  },
  {
    title: 'Personalization',
    subtitle: 'Operations · Jersey name & number printing queue',
    href: '/admin/personalization',
  },
  {
    title: 'Delivery & shipments',
    subtitle: 'Operations · Tanzania zones, rates & parcels',
    href: '/admin/delivery',
  },
  {
    title: 'Payments & refunds',
    subtitle: 'Operations · Transactions & statement reconciliation',
    href: '/admin/payments',
  },
  {
    title: 'Discounts',
    subtitle: 'Marketing · Promo codes & automatic promotions',
    href: '/admin/discounts',
  },
  {
    title: 'Campaigns & flash sales',
    subtitle: 'Marketing · Matchday promotions & subscribers',
    href: '/admin/marketing',
  },
  {
    title: 'Storefront CMS',
    subtitle: 'Marketing · Homepage editor, banners, pages & SEO',
    href: '/admin/storefront',
  },
  {
    title: 'Business analytics',
    subtitle: 'Insights · Sales, finance, football demand & cohorts',
    href: '/admin/analytics',
  },
  {
    title: 'Reports centre',
    subtitle: 'Insights · Standardized & custom CSV/print reports',
    href: '/admin/reports',
  },
  {
    title: 'Settings overview',
    subtitle: 'System · Store, commerce, security & system settings',
    href: '/admin/settings',
  },
  {
    title: 'Staff & invitations',
    subtitle: 'Administration · Employees, invites & location access',
    href: '/admin/settings/staff',
  },
  {
    title: 'Roles & permissions',
    subtitle: 'Administration · Role templates & permission matrix',
    href: '/admin/settings/roles',
  },
  {
    title: 'Activity logs',
    subtitle: 'Administration · Redacted administrative audit trail',
    href: '/admin/settings/activity',
  },
  {
    title: 'General store settings',
    subtitle: 'Business · Store branding, contact & display',
    href: '/admin/settings/general',
  },
  {
    title: 'Checkout settings',
    subtitle: 'Commerce · Guest checkout, fields & promo controls',
    href: '/admin/settings/checkout',
  },
  {
    title: 'Integrations',
    subtitle: 'System · Selcom, PostHog, Cloudflare R2 & messaging',
    href: '/admin/settings/integrations',
  },
  {
    title: 'Security policies',
    subtitle: 'Administration · Sessions, MFA policy & login limits',
    href: '/admin/settings/security',
  },
  {
    title: 'Maintenance & availability',
    subtitle: 'System · Store open, browsing-only or maintenance mode',
    href: '/admin/settings/maintenance',
  },
  {
    title: 'My profile & preferences',
    subtitle: 'Personal · Account details, density & notifications',
    href: '/admin/profile',
  },
];

function Navigation({
  path,
  permissionsSet,
  collapsed = false,
  close,
}: {
  path: string;
  permissionsSet: ReadonlySet<GranularPermission>;
  collapsed?: boolean;
  close?: () => void;
}) {
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const activeHref = findActiveNavHref(path);

  return (
    <nav className="admin-navigation" aria-label="Administration">
      {navigation.map(({ label, items }) => {
        // Hide navigation entries that the current staff member's role cannot access
        const accessibleItems = items.filter(
          item => !item.href || canAccessRoute(item.href, permissionsSet),
        );
        if (accessibleItems.length === 0) return null;

        const visible = collapsed || !closedGroups.includes(label);
        return (
          <section key={label} className="admin-nav-group" aria-label={label}>
            {!collapsed && (
              <button
                className="admin-nav-heading"
                type="button"
                aria-expanded={visible}
                onClick={() => {
                  setClosedGroups(previous =>
                    visible ? [...previous, label] : previous.filter(group => group !== label),
                  );
                }}
              >
                {label}
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            )}
            {visible && (
              <ul>
                {accessibleItems.map(({ href, label: itemLabel, icon: Icon }) => (
                  <li key={itemLabel}>
                    {href ? (
                      <Link
                        href={href}
                        className="admin-nav-link"
                        aria-current={href === activeHref ? 'page' : undefined}
                        aria-label={itemLabel}
                        title={collapsed ? itemLabel : undefined}
                        onNavigate={close}
                      >
                        <Icon aria-hidden="true" />
                        <span>{itemLabel}</span>
                      </Link>
                    ) : (
                      <span className="admin-nav-link" aria-disabled="true" title={itemLabel}>
                        <Icon aria-hidden="true" />
                        <span>{itemLabel}</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </nav>
  );
}

function Wordmark({
  storeName = 'JerseyTZ',
  subtitle = 'Store management',
}: {
  storeName?: string;
  subtitle?: string;
}) {
  const clean = storeName.replace(/\.$/, '');
  return (
    <Link className="admin-brand" href="/admin">
      <span className="admin-brand-mark" aria-hidden="true">
        {clean.charAt(0).toUpperCase() || 'J'}
        <span>.</span>
      </span>
      <span className="admin-brand-name">
        <strong>
          {clean}
          <span>.</span>
        </strong>
        <small>{subtitle}</small>
      </span>
    </Link>
  );
}

export function AdminShell({
  staff,
  previewStaffOptions = [],
  notifications = [],
  settingsRevision = 0,
  storeDisplayName = 'JerseyTZ',
  adminBrandSubtitle = 'Store management',
  storefrontUrl,
  children,
}: {
  staff: PreviewAccess;
  previewStaffOptions?: readonly { id: string; name: string; roleName: string; status: string }[];
  notifications?: readonly AdminNotificationItem[];
  settingsRevision?: number;
  storeDisplayName?: string;
  adminBrandSubtitle?: string;
  storefrontUrl: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const permissionsSet = useMemo(
    () => new Set<GranularPermission>(staff.permissions),
    [staff.permissions],
  );
  const routeAllowed = useMemo(() => canAccessRoute(path, permissionsSet), [path, permissionsSet]);

  const activeHref = findActiveNavHref(path);
  const activeGroup = navigation.find(group => group.items.some(item => item.href === activeHref));
  const activePage = activeGroup?.items.find(item => item.href === activeHref);
  const breadcrumbLabel = path.startsWith('/admin/profile')
    ? 'Profile'
    : (activePage?.label ?? 'Overview');
  const breadcrumbGroup = path.startsWith('/admin/profile')
    ? 'Account'
    : (activeGroup?.label ?? 'Workspace');

  const stored = useSyncExternalStore(subscribe, readPreference, () => false);
  const [override, setOverride] = useState<boolean>();
  const collapsed = override ?? stored;
  const drawer = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const notifDialog = useRef<HTMLDialogElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [notifCategory, setNotifCategory] = useState<string>('all');
  const [localReadIds, setLocalReadIds] = useState<string[]>([]);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const mergedNotifications = useMemo(
    () => notifications.map(n => ({ ...n, read: n.read || localReadIds.includes(n.id) })),
    [notifications, localReadIds],
  );
  const unreadCount = mergedNotifications.filter(n => !n.read).length;
  const visibleNotifications = mergedNotifications.filter(
    n => notifCategory === 'all' || n.category === notifCategory,
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SEARCH_SHORTCUTS.filter(item => canAccessRoute(item.href, permissionsSet))
      .filter(
        item =>
          !q || item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [searchQuery, permissionsSet]);

  function toggleSidebar() {
    const next = !collapsed;
    try {
      localStorage.setItem(preferenceKey, String(next));
      window.dispatchEvent(new Event(preferenceEvent));
    } catch {
      setOverride(next);
    }
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !event.repeat &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault();
        search.current?.showModal();
      }
    }
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, []);

  async function markIdsRead(ids: string[]) {
    if (!ids.length) return;
    setLocalReadIds(prev => [...new Set([...prev, ...ids])]);
    await fetch('/admin-api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark-notifications-read',
        revision: settingsRevision,
        payload: { ids },
      }),
    }).catch(() => undefined);
    router.refresh();
  }

  async function switchDevPreviewStaff(nextStaffId: string) {
    setSwitchingRole(true);
    try {
      const res = await fetch('/admin-api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dev-switch-role', payload: { staffId: nextStaffId } }),
      });
      if (res.ok) router.refresh();
    } finally {
      setSwitchingRole(false);
    }
  }

  async function signOutAdmin() {
    setSigningOut(true);
    try {
      setAdminLoggedOutMarker();
      await callStaffApi('/auth/staff/logout', { method: 'POST' });
    } finally {
      router.replace('/admin/login');
      router.refresh();
    }
  }

  const avatarInitial = staff.name.charAt(0).toUpperCase() || 'S';

  return (
    <PermissionProvider staff={staff}>
      <div className="admin-shell" data-collapsed={collapsed || undefined}>
        <a className="admin-skip" href="#admin-main">
          Skip to main content
        </a>
        <aside className="admin-sidebar">
          <div className="admin-sidebar-brand">
            <Wordmark storeName={storeDisplayName} subtitle={adminBrandSubtitle} />
          </div>
          <Navigation path={path} permissionsSet={permissionsSet} collapsed={collapsed} />
          <div className="admin-sidebar-bottom">
            <button
              type="button"
              className="admin-collapse"
              onClick={toggleSidebar}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
              <span>{collapsed ? 'Expand' : 'Collapse sidebar'}</span>
            </button>
            <Link
              href="/admin/profile"
              className="admin-sidebar-account"
              title="Open personal administrative profile"
            >
              <span className="admin-avatar" aria-hidden="true">
                {avatarInitial}
              </span>
              <span>
                <strong>{staff.name}</strong>
                <small>{staff.roleLabel}</small>
              </span>
            </Link>
          </div>
        </aside>

        <div className="admin-workspace">
          <header className="admin-top">
            <div className="admin-top-start">
              <button
                type="button"
                className="admin-icon admin-mobile-toggle"
                aria-label="Open navigation"
                aria-haspopup="dialog"
                onClick={() => drawer.current?.showModal()}
              >
                <Menu size={20} />
              </button>
              <nav aria-label="Breadcrumb" className="admin-breadcrumb">
                <span>{breadcrumbGroup}</span>
                <ChevronRight size={13} aria-hidden="true" />
                <strong aria-current="page">{breadcrumbLabel}</strong>
              </nav>
            </div>
            <div className="admin-top-actions">
              <button
                type="button"
                className="admin-top-search"
                aria-haspopup="dialog"
                onClick={() => search.current?.showModal()}
              >
                <Search size={16} aria-hidden="true" />
                <span>Search admin</span>
                <kbd aria-hidden="true">⌘ K</kbd>
              </button>

              <button
                type="button"
                className="admin-icon"
                style={{ position: 'relative' }}
                aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
                aria-haspopup="dialog"
                onClick={() => notifDialog.current?.showModal()}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: 5,
                      right: 5,
                      minWidth: 15,
                      height: 15,
                      padding: '0 4px',
                      borderRadius: 999,
                      background: 'var(--admin-red)',
                      color: '#fff',
                      fontSize: 9.5,
                      fontWeight: 700,
                      lineHeight: '15px',
                    }}
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              <a className="admin-view-store" href={storefrontUrl}>
                View store
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>

              <details
                className="admin-profile"
                onBlur={event => {
                  if (!event.currentTarget.contains(event.relatedTarget))
                    event.currentTarget.open = false;
                }}
                onKeyDown={event => {
                  if (event.key === 'Escape' && event.currentTarget.open) {
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector('summary')?.focus();
                  }
                }}
              >
                <summary aria-label="Administrator profile" title="Administrator profile">
                  <span className="admin-avatar" aria-hidden="true">
                    {avatarInitial}
                  </span>
                  <ChevronDown size={13} aria-hidden="true" />
                </summary>
                <div className="admin-profile-menu" style={{ width: 265 }}>
                  <strong>{staff.name}</strong>
                  <p style={{ marginTop: 2 }}>{staff.roleLabel}</p>
                  <div
                    style={{
                      borderTop: '1px solid var(--admin-line)',
                      marginTop: 10,
                      paddingTop: 8,
                      display: 'grid',
                      gap: 2,
                    }}
                  >
                    <Link
                      href="/admin/profile"
                      style={{ marginTop: 0, padding: '4px 0', fontSize: 12 }}
                    >
                      <User size={13} /> My profile & preferences
                    </Link>
                    <Link
                      href="/admin/profile/security"
                      style={{ marginTop: 0, padding: '4px 0', fontSize: 12 }}
                    >
                      <Shield size={13} /> Security & sessions
                    </Link>
                    {canAccessRoute('/admin/settings', permissionsSet) && (
                      <Link
                        href="/admin/settings"
                        style={{ marginTop: 0, padding: '4px 0', fontSize: 12 }}
                      >
                        <Settings size={13} /> Store settings
                      </Link>
                    )}
                    <a
                      href={storefrontUrl}
                      style={{ marginTop: 0, padding: '4px 0', fontSize: 12 }}
                    >
                      View storefront <ArrowUpRight size={13} />
                    </a>
                    <button
                      type="button"
                      data-testid="admin-signout-button"
                      disabled={signingOut}
                      onClick={signOutAdmin}
                      style={{
                        marginTop: 2,
                        padding: '5px 0',
                        fontSize: 12,
                        color: 'var(--admin-red)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        textAlign: 'left',
                        fontWeight: 600,
                      }}
                    >
                      <LogOut size={13} /> {signingOut ? 'Signing out…' : 'Sign out'}
                    </button>
                  </div>

                  {staff.mode === 'preview' && previewStaffOptions.length > 0 && (
                    <div
                      style={{
                        borderTop: '1px solid var(--admin-line)',
                        marginTop: 10,
                        paddingTop: 9,
                      }}
                    >
                      <label
                        style={{
                          display: 'grid',
                          gap: 4,
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: 'var(--admin-amber)',
                        }}
                      >
                        <span>DEV ROLE PREVIEW (NON-AUTH)</span>
                        <select
                          value={staff.staffId}
                          disabled={switchingRole}
                          onChange={e => switchDevPreviewStaff(e.target.value)}
                          style={{
                            height: 30,
                            padding: '0 7px',
                            border: '1px solid var(--admin-line)',
                            borderRadius: 5,
                            background: 'var(--admin-surface)',
                            color: 'var(--admin-ink)',
                            fontSize: 11.5,
                            fontWeight: 600,
                          }}
                        >
                          {previewStaffOptions.map(opt => (
                            <option key={opt.id} value={opt.id}>
                              {opt.name} · {opt.roleName}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              </details>
            </div>
          </header>

          <main className="admin-main" id="admin-main">
            {routeAllowed ? (
              children
            ) : (
              <AccessDeniedView
                staffName={staff.name}
                roleLabel={staff.roleLabel}
                attemptedPath={path}
              />
            )}
          </main>
        </div>

        {/* Mobile navigation drawer */}
        <dialog
          className="admin-drawer"
          ref={drawer}
          aria-label="Admin navigation"
          onClick={event => {
            if (event.target === event.currentTarget) drawer.current?.close();
          }}
        >
          <div className="admin-drawer-inner">
            <div className="admin-drawer-heading">
              <Wordmark storeName={storeDisplayName} subtitle={adminBrandSubtitle} />
              <button
                className="admin-icon"
                aria-label="Close navigation"
                onClick={() => drawer.current?.close()}
              >
                <X size={19} />
              </button>
            </div>
            <Navigation
              path={path}
              permissionsSet={permissionsSet}
              close={() => drawer.current?.close()}
            />
          </div>
        </dialog>

        {/* Global Search Dialog (⌘K) */}
        <dialog
          className="admin-dialog"
          style={{ width: 'min(520px, calc(100% - 32px))' }}
          ref={search}
          aria-labelledby="admin-search-title"
          onClick={event => {
            if (event.target === event.currentTarget) search.current?.close();
          }}
        >
          <div className="admin-dialog-body" style={{ display: 'grid', gap: 12 }}>
            <div>
              <h2 id="admin-search-title">Quick jump & search</h2>
              <button
                type="button"
                className="admin-icon"
                aria-label="Close search"
                onClick={() => search.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            <input
              type="search"
              placeholder="Search workspaces, settings, roles, analytics…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                height: 36,
                padding: '0 11px',
                border: '1px solid #dcdce0',
                borderRadius: 6,
                fontSize: 13,
                width: '100%',
              }}
            />
            <ul style={{ display: 'grid', gap: 4, maxHeight: 310, overflowY: 'auto' }}>
              {searchResults.map(res => (
                <li key={res.href}>
                  <Link
                    href={res.href}
                    onNavigate={() => search.current?.close()}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: '1px solid var(--admin-line)',
                      marginTop: 0,
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: 12.5 }}>{res.title}</strong>
                      <small style={{ color: 'var(--admin-secondary)', fontSize: 11 }}>
                        {res.subtitle}
                      </small>
                    </div>
                    <ChevronRight size={14} />
                  </Link>
                </li>
              ))}
              {searchResults.length === 0 && (
                <li style={{ padding: '14px 4px', color: 'var(--admin-secondary)', fontSize: 12 }}>
                  No matching accessible admin sections for “{searchQuery}”.
                </li>
              )}
            </ul>
          </div>
        </dialog>

        {/* Operational Notification Centre Dialog */}
        <dialog
          className="admin-dialog"
          style={{ width: 'min(520px, calc(100% - 32px))' }}
          ref={notifDialog}
          aria-labelledby="admin-notification-title"
          onClick={event => {
            if (event.target === event.currentTarget) notifDialog.current?.close();
          }}
        >
          <div className="admin-dialog-body" style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 id="admin-notification-title">
                Operational notifications ({unreadCount} unread)
              </h2>
              <button
                type="button"
                className="admin-icon"
                aria-label="Close notifications"
                onClick={() => notifDialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <select
                value={notifCategory}
                onChange={e => setNotifCategory(e.target.value)}
                style={{
                  height: 30,
                  padding: '0 8px',
                  border: '1px solid var(--admin-line)',
                  borderRadius: 5,
                  fontSize: 12,
                  background: '#fff',
                }}
              >
                <option value="all">All categories</option>
                <option value="orders">Orders</option>
                <option value="payments">Payments & refunds</option>
                <option value="inventory">Inventory</option>
                <option value="operations">Printing & delivery</option>
                <option value="support">Support</option>
                <option value="staff">Staff</option>
                <option value="cms">Storefront & campaigns</option>
              </select>

              {unreadCount > 0 && (
                <button
                  type="button"
                  className="catalog-button"
                  style={{ minHeight: 28, fontSize: 11.5 }}
                  onClick={() =>
                    markIdsRead(mergedNotifications.filter(n => !n.read).map(n => n.id))
                  }
                >
                  <CheckCheck size={13} /> Mark all read
                </button>
              )}
            </div>

            {visibleNotifications.length === 0 ? (
              <p style={{ padding: '16px 0', color: 'var(--admin-secondary)', fontSize: 12.5 }}>
                No active operational alerts in this category.
              </p>
            ) : (
              <ul style={{ display: 'grid', gap: 6, maxHeight: 340, overflowY: 'auto' }}>
                {visibleNotifications.map(n => (
                  <li
                    key={n.id}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 6,
                      border: '1px solid var(--admin-line)',
                      background: n.read ? 'var(--admin-white)' : 'var(--admin-surface)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {!n.read && (
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              background: 'var(--admin-red)',
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <Link
                          href={n.href}
                          onNavigate={() => {
                            if (!n.read) markIdsRead([n.id]);
                            notifDialog.current?.close();
                          }}
                          style={{ marginTop: 0, fontWeight: 680, fontSize: 12.5 }}
                        >
                          {n.title}
                        </Link>
                      </div>
                      <p style={{ marginTop: 3, fontSize: 11.5, color: 'var(--admin-secondary)' }}>
                        {n.description}
                      </p>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markIdsRead([n.id])}
                        style={{
                          fontSize: 11,
                          color: 'var(--admin-secondary)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Mark read
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div
              style={{
                borderTop: '1px solid var(--admin-line)',
                paddingTop: 8,
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
              }}
            >
              <Link
                href="/admin/settings/notifications"
                onNavigate={() => notifDialog.current?.close()}
                style={{ marginTop: 0 }}
              >
                Notification settings →
              </Link>
              <Link
                href="/admin/profile/notifications"
                onNavigate={() => notifDialog.current?.close()}
                style={{ marginTop: 0 }}
              >
                My alert preferences →
              </Link>
            </div>
          </div>
        </dialog>
      </div>
    </PermissionProvider>
  );
}
