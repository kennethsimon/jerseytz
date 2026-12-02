'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Bell,
  Boxes,
  Building2,
  CheckCircle2,
  CreditCard,
  Database,
  Globe,
  KeyRound,
  LayoutGrid,
  ListChecks,
  Lock,
  MapPin,
  Paintbrush,
  Percent,
  Plug,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Sliders,
  Store,
  ToggleLeft,
  Truck,
  UserCheck,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { callStaffApi } from '../../lib/auth/browser-client';
import type { SystemSettingsState } from '../../lib/settings/model';
import { PERMISSION_IDS, type RoleRecord } from '../../lib/settings/permissions';
import { usePermissions } from './PermissionContext';

export type SettingsNavEntry = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  group: 'Overview' | 'Business' | 'Commerce' | 'Administration' | 'System';
};

export const SETTINGS_NAV_ITEMS: readonly SettingsNavEntry[] = [
  {
    href: '/admin/settings',
    label: 'Settings overview',
    description: 'Central directory of store, staff and system configuration.',
    icon: LayoutGrid,
    group: 'Overview',
  },
  // Business
  {
    href: '/admin/settings/general',
    label: 'General',
    description: 'Store display name, branding, contact channels and defaults.',
    icon: Store,
    group: 'Business',
  },
  {
    href: '/admin/settings/business',
    label: 'Business information',
    description: 'Private legal registration, TIN and corporate address.',
    icon: Building2,
    group: 'Business',
  },
  {
    href: '/admin/settings/locations',
    label: 'Locations',
    description: 'Retail stores, warehouses, pickup points and print facilities.',
    icon: MapPin,
    group: 'Business',
  },
  {
    href: '/admin/settings/currency',
    label: 'Currency & timezone',
    description: 'TZS formatting, Africa/Dar_es_Salaam and language settings.',
    icon: Globe,
    group: 'Business',
  },
  {
    href: '/admin/settings/taxes',
    label: 'Taxes',
    description: 'Optional tax rules, inclusive/exclusive basis and order snapshots.',
    icon: Percent,
    group: 'Business',
  },
  // Commerce
  {
    href: '/admin/settings/orders',
    label: 'Orders',
    description: 'Order reference prefix, unpaid expiry and reservation windows.',
    icon: ShoppingBag,
    group: 'Commerce',
  },
  {
    href: '/admin/settings/checkout',
    label: 'Checkout',
    description: 'Guest checkout, required fields, pickup and discount codes.',
    icon: ShoppingCart,
    group: 'Commerce',
  },
  {
    href: '/admin/settings/customers',
    label: 'Customer accounts',
    description: 'Registration availability, password rules and account deletion.',
    icon: UserCheck,
    group: 'Commerce',
  },
  {
    href: '/admin/settings/inventory',
    label: 'Inventory',
    description: 'Low-stock thresholds, default warehouse and out-of-stock rules.',
    icon: Boxes,
    group: 'Commerce',
  },
  {
    href: '/admin/settings/personalization',
    label: 'Personalization',
    description: 'TZS 5,000 printing fee, character limits, QC and rework reasons.',
    icon: Paintbrush,
    group: 'Commerce',
  },
  {
    href: '/admin/settings/payments',
    label: 'Payments',
    description: 'Mobile money, card, COD rules and provider modes.',
    icon: CreditCard,
    group: 'Commerce',
  },
  {
    href: '/admin/settings/delivery',
    label: 'Delivery',
    description: 'Tanzania zones, courier dispatch defaults and store pickup.',
    icon: Truck,
    group: 'Commerce',
  },
  // Administration
  {
    href: '/admin/settings/staff',
    label: 'Staff',
    description: 'Manage employees, locations, account statuses and invitations.',
    icon: Users,
    group: 'Administration',
  },
  {
    href: '/admin/settings/roles',
    label: 'Roles',
    description: 'Protected owner, default templates and custom staff roles.',
    icon: Shield,
    group: 'Administration',
  },
  {
    href: '/admin/settings/permissions',
    label: 'Permissions',
    description: `Centralized ${PERMISSION_IDS.length}-permission registry and dependency matrix.`,
    icon: KeyRound,
    group: 'Administration',
  },
  {
    href: '/admin/settings/activity',
    label: 'Activity logs',
    description: 'Redacted administrative audit trail with before/after diffs.',
    icon: ListChecks,
    group: 'Administration',
  },
  {
    href: '/admin/settings/security',
    label: 'Security',
    description: 'Session timeouts, MFA enforcement policy and lockout limits.',
    icon: Lock,
    group: 'Administration',
  },
  // System
  {
    href: '/admin/settings/notifications',
    label: 'Notifications',
    description: 'Operational alerts and per-event channel preferences.',
    icon: Bell,
    group: 'System',
  },
  {
    href: '/admin/settings/integrations',
    label: 'Integrations',
    description: 'Selcom, Snippe, AzamPay, PostHog, Cloudflare R2 & messaging.',
    icon: Plug,
    group: 'System',
  },
  {
    href: '/admin/settings/features',
    label: 'Feature management',
    description: 'Toggle wishlist, printing, flash sales, promos and COD.',
    icon: ToggleLeft,
    group: 'System',
  },
  {
    href: '/admin/settings/maintenance',
    label: 'Maintenance',
    description: 'Open, browsing-only, checkout-disabled or maintenance mode.',
    icon: Wrench,
    group: 'System',
  },
  {
    href: '/admin/settings/data',
    label: 'Data management',
    description: 'Formula-safe bulk exports, retention schedules and backups.',
    icon: Database,
    group: 'System',
  },
];

export const PROFILE_TABS = [
  { href: '/admin/profile', label: 'Personal profile' },
  { href: '/admin/profile/preferences', label: 'Preferences' },
  { href: '/admin/profile/security', label: 'Security & MFA' },
  { href: '/admin/profile/sessions', label: 'Active sessions' },
  { href: '/admin/profile/notifications', label: 'Notifications' },
] as const;

export function useSettingsMutation(initialSettings: SystemSettingsState) {
  const router = useRouter();
  const { staff } = usePermissions();
  const [settings, setSettings] = useState<SystemSettingsState>(initialSettings);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSettings(initialSettings);
  }, [initialSettings]);

  async function mutate(
    action: string,
    payload: Record<string, unknown>,
    successMessage?: string,
  ): Promise<{ ok: boolean; settings?: SystemSettingsState; meta?: Record<string, unknown> }> {
    setPending(true);
    setError(null);
    setFeedback(null);
    try {
      if (staff.mode === 'authenticated') {
        const authActions = new Set([
          'save-role',
          'duplicate-role',
          'delete-or-archive-role',
          'invite-staff',
          'resend-invitation',
          'revoke-invitation',
          'update-staff',
          'staff-status',
          'update-personal-profile',
          'save-security',
        ]);

        if (authActions.has(action)) {
          let meta: Record<string, unknown> | undefined;
          if (action === 'save-role') {
            const roleId = typeof payload.id === 'string' && payload.id ? payload.id : null;
            const res = await callStaffApi<RoleRecord>(
              roleId ? `/admin/roles/${roleId}` : '/admin/roles',
              {
                method: roleId ? 'PATCH' : 'POST',
                body: {
                  name: payload.name,
                  description: payload.description,
                  locationScope: payload.locationScope,
                  permissions: payload.permissions,
                },
              },
            );
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to save role.');
              return { ok: false };
            }
            if (res.data) {
              meta = { role: res.data };
              setSettings(prev => {
                const exists = prev.roles.some(r => r.id === res.data!.id);
                return {
                  ...prev,
                  roles: exists
                    ? prev.roles.map(r => (r.id === res.data!.id ? res.data! : r))
                    : [...prev.roles, res.data!],
                };
              });
            }
          } else if (action === 'duplicate-role') {
            const res = await callStaffApi<RoleRecord>(
              `/admin/roles/${String(payload.roleId)}/duplicate`,
              { method: 'POST', body: {} },
            );
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to duplicate role.');
              return { ok: false };
            }
            if (res.data) {
              meta = { role: res.data };
            }
          } else if (action === 'delete-or-archive-role') {
            const targetRoleId = String(payload.roleId);
            const res = await callStaffApi<void>(`/admin/roles/${targetRoleId}`, {
              method: 'DELETE',
            });
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to delete role.');
              return { ok: false };
            }
            setSettings(prev => ({
              ...prev,
              roles: prev.roles.filter(r => r.id !== targetRoleId),
            }));
          } else if (action === 'invite-staff') {
            const res = await callStaffApi<Record<string, unknown>>('/admin/staff/invitations', {
              method: 'POST',
              body: payload,
            });
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to send staff invitation.');
              return { ok: false };
            }
            meta = { invitation: res.data };
          } else if (action === 'resend-invitation') {
            const res = await callStaffApi<Record<string, unknown>>(
              `/admin/staff/invitations/${String(payload.invitationId)}/resend`,
              { method: 'POST', body: {} },
            );
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to renew invitation.');
              return { ok: false };
            }
          } else if (action === 'revoke-invitation') {
            const res = await callStaffApi<Record<string, unknown>>(
              `/admin/staff/invitations/${String(payload.invitationId)}/revoke`,
              { method: 'POST', body: { reason: payload.reason || undefined } },
            );
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to revoke invitation.');
              return { ok: false };
            }
          } else if (action === 'update-staff') {
            const { staffId, ...rest } = payload;
            const res = await callStaffApi<Record<string, unknown>>(
              `/admin/staff/${String(staffId)}`,
              { method: 'PATCH', body: rest },
            );
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to update staff profile.');
              return { ok: false };
            }
          } else if (action === 'staff-status') {
            const targetStatus = String(payload.status);
            const endpoint =
              targetStatus === 'active'
                ? 'reactivate'
                : targetStatus === 'archived'
                  ? 'disable'
                  : 'suspend';
            const res = await callStaffApi<Record<string, unknown>>(
              `/admin/staff/${String(payload.staffId)}/${endpoint}`,
              { method: 'POST', body: { reason: payload.reason || undefined } },
            );
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to update staff status.');
              return { ok: false };
            }
          } else if (action === 'update-personal-profile') {
            const res = await callStaffApi<Record<string, unknown>>('/admin/me/profile', {
              method: 'PATCH',
              body: payload,
            });
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to save personal profile.');
              return { ok: false };
            }
          } else if (action === 'save-security') {
            const res = await callStaffApi<SystemSettingsState['security']>(
              '/admin/security/policy',
              { method: 'PATCH', body: payload },
            );
            if (!res.ok) {
              setError(res.errorMessage || 'Unable to save security policy.');
              return { ok: false };
            }
            if (res.data) {
              setSettings(prev => ({ ...prev, security: res.data! }));
            }
          }

          if (successMessage) setFeedback(successMessage);
          router.refresh();
          return { ok: true, meta };
        }
      }

      const res = await fetch('/admin-api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, revision: settings.revision, payload }),
      });
      if (res.status === 404) {
        setError('This non-identity store setting module is scheduled in a later backend phase.');
        return { ok: false };
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Unable to save changes.');
        return { ok: false };
      }
      if (json.settings) setSettings(json.settings);
      if (successMessage) setFeedback(successMessage);
      router.refresh();
      return { ok: true, settings: json.settings, meta: json.meta };
    } catch {
      setError('Network error while saving settings.');
      return { ok: false };
    } finally {
      setPending(false);
    }
  }

  return { settings, setSettings, pending, feedback, error, setError, setFeedback, mutate };
}

export function SettingsWorkspaceShell({
  title,
  description,
  actions,
  dirty = false,
  saving = false,
  onSave,
  onDiscard,
  feedback,
  error,
  children,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  dirty?: boolean;
  saving?: boolean;
  onSave?: () => void;
  onDiscard?: () => void;
  feedback?: string | null;
  error?: string | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { canAccessPath } = usePermissions();
  const [navSearch, setNavSearch] = useState('');

  // Warn before closing tab with unsaved form changes
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const accessibleNav = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    return SETTINGS_NAV_ITEMS.filter(item => {
      if (!canAccessPath(item.href)) return false;
      if (q && !item.label.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [canAccessPath, navSearch]);

  const groups: SettingsNavEntry['group'][] = [
    'Overview',
    'Business',
    'Commerce',
    'Administration',
    'System',
  ];

  const isNavActive = (href: string) =>
    href === '/admin/settings'
      ? pathname === '/admin/settings'
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="stg-shell">
      {/* Contextual Desktop Settings Sidebar */}
      <aside className="stg-sidebar" aria-label="Settings navigation">
        <input
          type="search"
          className="stg-nav-search"
          placeholder="Filter settings…"
          value={navSearch}
          onChange={e => setNavSearch(e.target.value)}
        />
        {groups.map(grp => {
          const items = accessibleNav.filter(i => i.group === grp);
          if (!items.length) return null;
          return (
            <div key={grp} className="stg-nav-group">
              {grp !== 'Overview' && <div className="stg-nav-group-label">{grp}</div>}
              {items.map(item => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="stg-nav-link"
                    data-active={isNavActive(item.href) ? 'true' : undefined}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </aside>

      {/* Mobile Settings Selector */}
      <div className="stg-mobile-nav">
        <Sliders size={15} />
        <select
          aria-label="Navigate settings section"
          value={accessibleNav.find(i => isNavActive(i.href))?.href ?? '/admin/settings'}
          onChange={e => router.push(e.target.value)}
        >
          {accessibleNav.map(item => (
            <option key={item.href} value={item.href}>
              {item.group === 'Overview' ? item.label : `${item.group} · ${item.label}`}
            </option>
          ))}
        </select>
      </div>

      {/* Main Settings Content Column */}
      <div className="stg-main">
        <header className="stg-header">
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {actions && <div className="catalog-actions">{actions}</div>}
        </header>

        {feedback && (
          <div
            className="catalog-feedback"
            role="status"
            style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <CheckCircle2 size={15} /> <span>{feedback}</span>
          </div>
        )}
        {error && (
          <div
            className="catalog-alert"
            role="alert"
            style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <AlertTriangle size={15} /> <span>{error}</span>
          </div>
        )}

        {children}

        {dirty && onSave && (
          <div className="stg-dirty-bar" role="region" aria-label="Unsaved changes">
            <span>You have unsaved configuration changes.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              {onDiscard && (
                <button
                  type="button"
                  className="catalog-button"
                  disabled={saving}
                  onClick={onDiscard}
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                className="catalog-button catalog-primary"
                style={{ background: '#fff', color: '#171717', borderColor: '#fff' }}
                disabled={saving}
                onClick={onSave}
              >
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* =========================================================
   MODULE A — /admin/settings (Settings Overview Hub)
   ========================================================= */
export function SettingsOverviewHub({
  settings,
  locationsCount,
}: {
  settings: SystemSettingsState;
  locationsCount: number;
}) {
  const { canAccessPath } = usePermissions();
  const [query, setQuery] = useState('');

  const statusFor = (
    href: string,
  ): { label: string; tone?: 'success' | 'warning' | 'danger' | 'info' } | null => {
    switch (href) {
      case '/admin/settings/general':
        return { label: settings.general.storeDisplayName, tone: 'success' };
      case '/admin/settings/locations':
        return { label: `${locationsCount} active` };
      case '/admin/settings/currency':
        return { label: 'TZS · EAT' };
      case '/admin/settings/taxes':
        return settings.taxes.enabled
          ? { label: `${settings.taxes.rules.length} rule(s)`, tone: 'info' }
          : { label: 'Disabled' };
      case '/admin/settings/staff':
        return { label: `${settings.staff.filter(s => s.status === 'active').length} active` };
      case '/admin/settings/roles':
        return { label: `${settings.roles.filter(r => !r.archived).length} roles` };
      case '/admin/settings/activity':
        return { label: `${settings.activities.length} logged` };
      case '/admin/settings/maintenance':
        return settings.maintenance.availabilityMode === 'open'
          ? { label: 'Store open', tone: 'success' }
          : { label: settings.maintenance.availabilityMode, tone: 'warning' };
      case '/admin/settings/personalization':
        return settings.personalization.enabled
          ? {
              label: `TZS ${settings.personalization.defaultFee.toLocaleString('en-TZ')}`,
              tone: 'success',
            }
          : { label: 'Paused', tone: 'warning' };
      default:
        return null;
    }
  };

  const groups: ('Business' | 'Commerce' | 'Administration' | 'System')[] = [
    'Business',
    'Commerce',
    'Administration',
    'System',
  ];

  const filtered = SETTINGS_NAV_ITEMS.filter(item => {
    if (item.group === 'Overview') return false;
    if (!canAccessPath(item.href)) return false;
    const q = query.trim().toLowerCase();
    return !q || item.label.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
  });

  return (
    <SettingsWorkspaceShell
      title="Settings"
      description="Configure store operations, commerce policies, employee access, integrations and security."
      actions={
        <input
          type="search"
          placeholder="Search all settings…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          style={{
            height: 34,
            width: 220,
            padding: '0 10px',
            border: '1px solid #dcdce0',
            borderRadius: 6,
            background: '#fff',
            fontSize: 12,
          }}
        />
      }
    >
      {groups.map(grp => {
        const items = filtered.filter(i => i.group === grp);
        if (!items.length) return null;
        return (
          <section key={grp} className="stg-hub-section" aria-label={grp}>
            <h2>{grp}</h2>
            <div className="stg-hub-grid">
              {items.map(item => {
                const Icon = item.icon;
                const badge = statusFor(item.href);
                return (
                  <Link key={item.href} href={item.href} className="stg-hub-card">
                    <span className="stg-hub-icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span className="stg-hub-body">
                      <span className="stg-hub-title">
                        <span>{item.label}</span>
                        {badge && (
                          <span className="stg-badge" data-tone={badge.tone}>
                            {badge.label}
                          </span>
                        )}
                      </span>
                      <span className="stg-hub-desc">{item.description}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </SettingsWorkspaceShell>
  );
}
