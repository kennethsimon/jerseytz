'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  CheckCheck,
  Database,
  Download,
  Info,
  Lock,
  Plug,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  IntegrationConfigRecord,
  StoreAvailabilityMode,
  SystemSettingsState,
} from '../../lib/settings/model';
import type { AdminNotificationItem } from '../../lib/settings/notifications';
import { useCan, usePermissions } from './PermissionContext';
import { SettingsWorkspaceShell, useSettingsMutation } from './SettingsShell';

/* =========================================================
   MODULE R — /admin/settings/notifications
   ========================================================= */
export function NotificationSettingsView({
  initialSettings,
  notifications,
}: {
  initialSettings: SystemSettingsState;
  notifications: readonly AdminNotificationItem[];
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [prefs, setPrefs] = useState(settings.notificationPreferences);
  const dirty = JSON.stringify(prefs) !== JSON.stringify(settings.notificationPreferences);

  const emailIntegration = settings.integrations.find(i => i.id === 'transactional-email');
  const smsIntegration = settings.integrations.find(i => i.id === 'sms-gateway');
  const waIntegration = settings.integrations.find(i => i.id === 'whatsapp-business');

  return (
    <SettingsWorkspaceShell
      title="Notification centre & preferences"
      description="Configure operational alert channels and inspect active store notifications."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() =>
        mutate('save-notifications', { preferences: prefs }, 'Notification preferences updated.')
      }
      onDiscard={() => setPrefs(settings.notificationPreferences)}
      feedback={feedback}
      error={error}
    >
      <div className="an-notice">
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Honest external channel status:</strong> In-app notifications operate live from
          real operational events. External channels — Email (
          {emailIntegration?.status ?? 'not-configured'}), SMS (
          {smsIntegration?.status ?? 'not-configured'}), WhatsApp (
          {waIntegration?.status ?? 'not-configured'}) and Push (not-configured) — store your
          routing preferences now without simulating fake external message delivery.
        </div>
      </div>

      {/* Active Operational Notification Feed */}
      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>
              Active operational notifications ({notifications.filter(n => !n.read).length} unread)
            </h2>
            <p>
              Generated strictly from verified orders, payments, inventory, printing and support
              records
            </p>
          </div>
          {notifications.some(n => !n.read) && (
            <button
              type="button"
              className="catalog-button"
              disabled={pending}
              onClick={() =>
                mutate(
                  'mark-notifications-read',
                  { ids: notifications.map(n => n.id) },
                  'Marked all notifications as read.',
                )
              }
            >
              <CheckCheck size={14} /> Mark all read
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="an-empty">
            <strong>No active operational alerts</strong>
            <span>
              New alerts appear automatically when orders, stock thresholds or reconciliations need
              attention.
            </span>
          </div>
        ) : (
          <ul className="an-insights-list">
            {notifications.map(n => (
              <li
                key={n.id}
                className="an-insight-row"
                data-tone={n.severity === 'critical' ? 'warn' : undefined}
              >
                <div>
                  <Link href={n.href} className="catalog-link">
                    <strong>{n.title}</strong>
                  </Link>
                  <div style={{ fontSize: 11.5, color: 'var(--admin-secondary)', marginTop: 2 }}>
                    {n.description}
                  </div>
                </div>
                <span className="stg-badge" data-tone={n.read ? undefined : 'info'}>
                  {n.read ? 'Read' : 'Unread'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Event × Channel Matrix */}
      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Event channel preferences</h2>
            <p>Choose which operational events trigger in-app and future external notifications</p>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Operational event</th>
                <th>In-app (Live)</th>
                <th>Email (Prep)</th>
                <th>SMS (Prep)</th>
                <th>WhatsApp (Prep)</th>
                <th>Push (Prep)</th>
              </tr>
            </thead>
            <tbody>
              {prefs.map((row, idx) => (
                <tr key={row.eventKey}>
                  <td>
                    <strong>{row.label}</strong>
                    <div style={{ fontSize: 11, color: 'var(--admin-secondary)' }}>
                      <code>{row.eventKey}</code>
                    </div>
                  </td>
                  {(['inApp', 'email', 'sms', 'whatsapp', 'push'] as const).map(ch => (
                    <td key={ch}>
                      <input
                        type="checkbox"
                        checked={row[ch]}
                        disabled={!canManage}
                        onChange={e =>
                          setPrefs(prev =>
                            prev.map((p, i) => (i === idx ? { ...p, [ch]: e.target.checked } : p)),
                          )
                        }
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE S — /admin/settings/integrations
   ========================================================= */
export function IntegrationsWorkspaceView({
  initialSettings,
}: {
  initialSettings: SystemSettingsState;
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('integrations.manage');
  const [editing, setEditing] = useState<IntegrationConfigRecord | null>(null);
  const [envVal, setEnvVal] = useState<'sandbox' | 'production'>('sandbox');
  const [enabledVal, setEnabledVal] = useState(false);
  const [publicFields, setPublicFields] = useState<Record<string, string>>({});

  function openIntegration(item: IntegrationConfigRecord) {
    setEditing(item);
    setEnvVal(item.environment);
    setEnabledVal(item.enabled);
    setPublicFields({ ...item.publicConfig });
  }

  async function saveIntegration() {
    if (!editing) return;
    const res = await mutate(
      'save-integration',
      {
        integrationId: editing.id,
        enabled: enabledVal,
        environment: envVal,
        publicConfig: publicFields,
      },
      `Updated public configuration for ${editing.name}.`,
    );
    if (res.ok) setEditing(null);
  }

  const categories: [IntegrationConfigRecord['category'], string][] = [
    ['payments', 'Payments (Tanzania Mobile Money & Cards)'],
    ['analytics', 'Product & Behavioural Analytics'],
    ['storage', 'Media & Object Storage'],
    ['communications', 'Transactional Email, SMS & WhatsApp'],
    ['delivery', 'Delivery & Courier Logistics'],
  ];

  const toneForStatus = (st: IntegrationConfigRecord['status']) =>
    st === 'connected'
      ? 'success'
      : st === 'configured-unverified'
        ? 'info'
        : st === 'incomplete' || st === 'error'
          ? 'warning'
          : undefined;

  return (
    <SettingsWorkspaceShell
      title="Integrations"
      description="Manage payment gateways, analytics, object storage and messaging provider metadata."
      feedback={feedback}
      error={error}
    >
      <div className="an-notice">
        <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Zero browser secret storage & honest connection state:</strong> Private API keys
          and webhook secrets are never entered into or stored in frontend state, localStorage, or
          public environment variables. Providers remain <code>configured-unverified</code> or{' '}
          <code>not-configured</code> until verified by a signed backend handshake — never marked
          connected merely from environment variables.
        </div>
      </div>

      {categories.map(([catId, catLabel]) => {
        const items = settings.integrations.filter(i => i.category === catId);
        return (
          <section key={catId} className="stg-hub-section">
            <h2>{catLabel}</h2>
            <div className="stg-hub-grid">
              {items.map(item => (
                <article key={item.id} className="stg-card" style={{ padding: 14, gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="stg-hub-icon">
                        <Plug size={15} />
                      </span>
                      <div>
                        <strong style={{ fontSize: 13 }}>{item.name}</strong>
                        <div style={{ fontSize: 11, color: 'var(--admin-secondary)' }}>
                          Env: {item.environment}
                        </div>
                      </div>
                    </div>
                    <span className="stg-badge" data-tone={toneForStatus(item.status)}>
                      {item.status}
                    </span>
                  </div>
                  <p style={{ fontSize: 11.5, color: 'var(--admin-secondary)', margin: 0 }}>
                    {item.purpose}
                  </p>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginTop: 'auto',
                    }}
                  >
                    <small style={{ color: 'var(--admin-muted)', fontSize: 11 }}>
                      {item.lastVerifiedAt
                        ? `Verified ${item.lastVerifiedAt.slice(0, 10)}`
                        : 'Unverified (no backend handshake)'}
                    </small>
                    <button
                      type="button"
                      className="catalog-button"
                      style={{ minHeight: 28, fontSize: 11.5 }}
                      onClick={() => openIntegration(item)}
                    >
                      Configure
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}

      {editing && (
        <div
          className="an-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditing(null)}
        >
          <div className="an-drawer" onClick={e => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '1px solid var(--admin-line)',
                paddingBottom: 12,
              }}
            >
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 720 }}>{editing.name}</h2>
                <p style={{ fontSize: 12, color: 'var(--admin-secondary)', marginTop: 2 }}>
                  Status: {editing.status}
                </p>
              </div>
              <button type="button" className="catalog-button" onClick={() => setEditing(null)}>
                <X size={14} /> Close
              </button>
            </div>

            <p style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>
              {editing.setupInstructions}
            </p>

            <div className="stg-grid-2">
              <label className="catalog-field">
                <span>Environment</span>
                <select
                  value={envVal}
                  disabled={!canManage}
                  onChange={e => setEnvVal(e.target.value as 'sandbox' | 'production')}
                >
                  <option value="sandbox">Sandbox / Test</option>
                  <option value="production">Production</option>
                </select>
              </label>
              <label className="catalog-check" style={{ alignSelf: 'end', paddingBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={enabledVal}
                  disabled={!canManage}
                  onChange={e => setEnabledVal(e.target.checked)}
                />
                Enable provider adapter
              </label>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              <strong style={{ fontSize: 12 }}>Public non-secret identifiers</strong>
              {Object.entries(publicFields).map(([k, val]) => (
                <label key={k} className="catalog-field">
                  <span>{k}</span>
                  <input
                    type="text"
                    value={val}
                    disabled={!canManage}
                    onChange={e => setPublicFields({ ...publicFields, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>

            {editing.secretEnvKeys.length > 0 && (
              <div
                style={{
                  padding: 11,
                  borderRadius: 6,
                  background: 'var(--admin-surface)',
                  border: '1px solid var(--admin-line)',
                  display: 'grid',
                  gap: 6,
                }}
              >
                <strong style={{ fontSize: 12 }}>
                  Backend-only secret environment variables (masked reference)
                </strong>
                {editing.secretEnvKeys.map(sk => (
                  <div
                    key={sk}
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}
                  >
                    <code>{sk}</code>
                    <span style={{ color: 'var(--admin-muted)' }}>•••••••• (Server-only)</span>
                  </div>
                ))}
              </div>
            )}

            {editing.webhookEndpoint && (
              <div
                style={{
                  padding: 11,
                  borderRadius: 6,
                  background: 'var(--admin-surface)',
                  border: '1px solid var(--admin-line)',
                  fontSize: 11.5,
                }}
              >
                <strong>Prepared webhook boundary:</strong> <code>{editing.webhookEndpoint}</code>
                <div style={{ color: 'var(--admin-secondary)', marginTop: 4 }}>
                  Production requirements: HMAC signature verification, timestamp replay window,
                  idempotency key deduplication, schema validation and redacted error logging.
                </div>
              </div>
            )}

            {canManage && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="catalog-button" onClick={() => setEditing(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="catalog-button catalog-primary"
                  disabled={pending}
                  onClick={saveIntegration}
                >
                  Save metadata
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE T — /admin/settings/security
   ========================================================= */
export function SecuritySettingsView({
  initialSettings,
}: {
  initialSettings: SystemSettingsState;
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const { staff } = usePermissions();
  const canManage = useCan('security.manage');
  const [form, setForm] = useState(settings.security);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.security);

  return (
    <SettingsWorkspaceShell
      title="Security settings"
      description="Administrative authentication status, MFA policy, session timeouts and account lockout governance."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-security', form, 'Security policy settings saved.')}
      onDiscard={() => setForm(settings.security)}
      feedback={feedback}
      error={error}
    >
      <div className="an-notice" data-tone={staff.mode === 'authenticated' ? undefined : 'warn'}>
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          {staff.mode === 'authenticated' ? (
            <>
              <strong>Live PostgreSQL security policy enforcement:</strong> Thresholds configured
              below are persisted in <code>store_security_policies</code> and enforced immediately
              on Argon2id password validation, TOTP MFA policy, idle/absolute session expiration,
              invitation lifetimes, and account lockouts.
            </>
          ) : (
            <>
              <strong>Development preview notice:</strong> Workspace access is currently using local
              development preview profiles (`JERSEYTZ_ADMIN_PREVIEW=1`). Sign in via `/admin/login`
              to enforce live PostgreSQL security policies.
            </>
          )}
        </div>
      </div>

      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Authentication, MFA & session policies</h2>
            <p>Prepared policy parameters for production administrative enforcement</p>
          </div>
        </div>
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Multi-factor authentication (MFA) policy</span>
            <select
              value={form.mfaPolicy}
              disabled={!canManage}
              onChange={e =>
                setForm({ ...form, mfaPolicy: e.target.value as typeof form.mfaPolicy })
              }
            >
              <option value="optional">Optional for staff</option>
              <option value="owners-and-admins">Required for Store Owners & Administrators</option>
              <option value="all-staff">Required for all staff accounts</option>
            </select>
          </label>
          <label className="catalog-field">
            <span>Minimum staff password length (10–64)</span>
            <input
              type="number"
              min={10}
              max={64}
              value={form.passwordMinLength}
              disabled={!canManage}
              onChange={e => setForm({ ...form, passwordMinLength: Number(e.target.value) })}
            />
          </label>
          <label className="catalog-field">
            <span>Max administrative session duration (hours)</span>
            <input
              type="number"
              min={1}
              max={168}
              value={form.sessionDurationHours}
              disabled={!canManage}
              onChange={e => setForm({ ...form, sessionDurationHours: Number(e.target.value) })}
            />
          </label>
          <label className="catalog-field">
            <span>Idle session timeout (minutes)</span>
            <input
              type="number"
              min={5}
              max={480}
              value={form.idleTimeoutMinutes}
              disabled={!canManage}
              onChange={e => setForm({ ...form, idleTimeoutMinutes: Number(e.target.value) })}
            />
          </label>
          <label className="catalog-field">
            <span>Failed login attempt threshold</span>
            <input
              type="number"
              min={3}
              max={20}
              value={form.maxLoginAttempts}
              disabled={!canManage}
              onChange={e => setForm({ ...form, maxLoginAttempts: Number(e.target.value) })}
            />
          </label>
          <label className="catalog-field">
            <span>Account lockout duration (minutes)</span>
            <input
              type="number"
              min={5}
              max={1440}
              value={form.lockoutMinutes}
              disabled={!canManage}
              onChange={e => setForm({ ...form, lockoutMinutes: Number(e.target.value) })}
            />
          </label>
          <label className="catalog-field">
            <span>Staff invitation link expiration (hours)</span>
            <input
              type="number"
              min={1}
              max={336}
              value={form.invitationExpiryHours}
              disabled={!canManage}
              onChange={e => setForm({ ...form, invitationExpiryHours: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="stg-toggle-row">
          <div>
            <strong>Require step-up reauthentication for sensitive operations</strong>
            <p>
              Applies to ownership transfer, role escalation, refund payouts and bulk customer
              exports in production.
            </p>
          </div>
          <input
            type="checkbox"
            checked={form.requireReauthForSensitiveActions}
            disabled={!canManage}
            onChange={e => setForm({ ...form, requireReauthForSensitiveActions: e.target.checked })}
          />
        </div>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE U — /admin/settings/features
   ========================================================= */
export function FeatureManagementView({
  initialSettings,
}: {
  initialSettings: SystemSettingsState;
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [form, setForm] = useState(settings.features);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.features);

  const featureItems: { key: keyof typeof form; label: string; desc: string }[] = [
    {
      key: 'wishlist',
      label: 'Saved jersey wishlist (`/wishlist`)',
      desc: 'Allows shoppers to bookmark favourite club & national kits.',
    },
    {
      key: 'customerRegistration',
      label: 'Customer account registration (`/register`)',
      desc: 'Allows shoppers to create customer accounts.',
    },
    {
      key: 'guestCheckout',
      label: 'Guest checkout',
      desc: 'Allows checkout without signing in (cannot be disabled if Registration is also off).',
    },
    {
      key: 'personalization',
      label: 'Jersey name & number personalization',
      desc: 'Toggles custom printing on storefront product pages; preserves all existing print jobs.',
    },
    {
      key: 'discountCodes',
      label: 'Promotional discount codes',
      desc: 'Enables promo code entry at checkout; preserves historical order discounts.',
    },
    {
      key: 'flashSales',
      label: 'Scheduled flash sales',
      desc: 'Displays active flash sale countdown banners and badges on the storefront.',
    },
    {
      key: 'newsletter',
      label: 'Newsletter subscription capture',
      desc: 'Displays homepage newsletter opt-in sections; preserves existing subscriber list.',
    },
    {
      key: 'customerPickup',
      label: 'Customer store pickup',
      desc: 'Offers configured store pickup locations during checkout.',
    },
    {
      key: 'cashOnDelivery',
      label: 'Cash on delivery (COD)',
      desc: 'Offers COD on eligible Dar es Salaam zones; historical COD transactions remain intact.',
    },
  ];

  return (
    <SettingsWorkspaceShell
      title="Feature management"
      description="Control active storefront and commerce capabilities without affecting historical records."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-features', form, 'Storefront feature availability updated.')}
      onDiscard={() => setForm(settings.features)}
      feedback={feedback}
      error={error}
    >
      <section className="stg-card">
        {featureItems.map(item => (
          <div key={item.key} className="stg-toggle-row">
            <div>
              <strong>{item.label}</strong>
              <p>{item.desc}</p>
            </div>
            <input
              type="checkbox"
              checked={form[item.key]}
              disabled={!canManage}
              onChange={e => setForm({ ...form, [item.key]: e.target.checked })}
              style={{ width: 16, height: 16, accentColor: 'var(--admin-ink)' }}
            />
          </div>
        ))}
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE V — /admin/settings/maintenance
   ========================================================= */
export function MaintenanceSettingsView({
  initialSettings,
}: {
  initialSettings: SystemSettingsState;
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('maintenance.manage');
  const [form, setForm] = useState(settings.maintenance);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.maintenance);

  const modes: { id: StoreAvailabilityMode; label: string; desc: string }[] = [
    {
      id: 'open',
      label: 'Open for shopping & checkout',
      desc: 'Normal storefront browsing, bag, personalization and order placement.',
    },
    {
      id: 'browsing-only',
      label: 'Browsing only (checkout paused)',
      desc: 'Customers can browse jerseys and track existing orders; new checkout submissions are blocked.',
    },
    {
      id: 'checkout-disabled',
      label: 'Checkout temporarily disabled',
      desc: 'Displays a maintenance notice on checkout and blocks `/api/checkout/simulate` submissions.',
    },
    {
      id: 'maintenance',
      label: 'Full branded maintenance screen',
      desc: 'Shows the branded JerseyTZ maintenance screen while keeping `/track-order` and `/admin` accessible.',
    },
  ];

  return (
    <SettingsWorkspaceShell
      title="Store availability & maintenance"
      description="Manage storefront availability states while preserving order tracking and administrative access."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() =>
        mutate('save-maintenance', form, `Store availability set to "${form.availabilityMode}".`)
      }
      onDiscard={() => setForm(settings.maintenance)}
      feedback={feedback}
      error={error}
    >
      {form.availabilityMode !== 'open' && (
        <div className="an-notice" data-tone="warn">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Storefront checkout is currently restricted ({form.availabilityMode}).</strong>{' '}
            Existing customer order tracking (`/track-order`) and all `/admin` operations remain
            active.
          </div>
        </div>
      )}

      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Availability state</h2>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {modes.map(m => (
            <label
              key={m.id}
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'flex-start',
                padding: '11px 13px',
                borderRadius: 6,
                border:
                  form.availabilityMode === m.id
                    ? '1.5px solid var(--admin-ink)'
                    : '1px solid var(--admin-line)',
                background:
                  form.availabilityMode === m.id ? 'var(--admin-surface)' : 'var(--admin-white)',
                cursor: canManage ? 'pointer' : 'default',
              }}
            >
              <input
                type="radio"
                name="availabilityMode"
                checked={form.availabilityMode === m.id}
                disabled={!canManage}
                onChange={() => setForm({ ...form, availabilityMode: m.id })}
                style={{ marginTop: 3 }}
              />
              <div>
                <strong style={{ fontSize: 12.5 }}>{m.label}</strong>
                <div style={{ fontSize: 11.5, color: 'var(--admin-secondary)' }}>{m.desc}</div>
              </div>
            </label>
          ))}
        </div>

        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Customer-facing headline *</span>
            <input
              type="text"
              value={form.title}
              disabled={!canManage}
              onChange={e => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label className="catalog-field">
            <span>Expected reopening date/time (optional)</span>
            <input
              type="text"
              value={form.expectedReopenAt ?? ''}
              disabled={!canManage}
              onChange={e => setForm({ ...form, expectedReopenAt: e.target.value || null })}
              placeholder="e.g. Today at 18:00 EAT"
            />
          </label>
        </div>
        <label className="catalog-field">
          <span>Customer-facing message *</span>
          <textarea
            rows={2}
            value={form.message}
            disabled={!canManage}
            onChange={e => setForm({ ...form, message: e.target.value })}
          />
        </label>
        <label className="catalog-field">
          <span>Support contact shown on maintenance page (optional)</span>
          <input
            type="text"
            value={form.supportContact}
            disabled={!canManage}
            onChange={e => setForm({ ...form, supportContact: e.target.value })}
            placeholder="WhatsApp +255 … or support@jerseytz.co.tz"
          />
        </label>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE W — /admin/settings/data
   ========================================================= */
export function DataManagementView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const { canAny } = usePermissions();
  const canRetention = canAny(['data.delete', 'settings.manage']);
  const [retention, setRetention] = useState(settings.dataRetention);
  const dirty = JSON.stringify(retention) !== JSON.stringify(settings.dataRetention);

  const exportsList = [
    {
      label: 'Products catalogue (CSV)',
      href: '/admin-api/settings?export=products-csv',
      perm: ['products.read', 'data.export'] as const,
      desc: 'Jersey SKUs, seasons, editions and prices (unit costs included only with products.view_cost).',
    },
    {
      label: 'Inventory valuation (CSV)',
      href: '/admin-api/reports?export=csv&reportId=inventory-valuation',
      perm: ['inventory.export', 'analytics.view_financials'] as const,
      desc: 'Verified on-hand balances, available stock and unit-cost valuation.',
    },
    {
      label: 'Orders ledger (CSV)',
      href: '/admin-api/settings?export=orders-csv',
      perm: ['orders.export', 'data.export'] as const,
      desc: 'Recognized and pending customer orders with totals and regions.',
    },
    {
      label: 'Customer records (CSV)',
      href: '/admin-api/settings?export=customers-csv',
      perm: ['customers.export'] as const,
      desc: 'Restricted PII export requiring explicit customers.export permission.',
    },
    {
      label: 'Payment transactions (CSV)',
      href: '/admin-api/settings?export=payments-csv',
      perm: ['payments.export', 'analytics.view_financials'] as const,
      desc: 'Payment attempts, gateway references and reconciliation statuses.',
    },
    {
      label: 'Refund records (CSV)',
      href: '/admin-api/settings?export=refunds-csv',
      perm: ['payments.export', 'analytics.view_financials'] as const,
      desc: 'Requested, approved and completed TZS refund records.',
    },
    {
      label: 'Staff directory (CSV)',
      href: '/admin-api/settings?export=staff-csv',
      perm: ['staff.read', 'data.export'] as const,
      desc: 'Employee roles, departments, location scopes and statuses.',
    },
    {
      label: 'Sanitized store configuration (JSON)',
      href: '/admin-api/settings?export=config-json',
      perm: ['data.export', 'settings.manage'] as const,
      desc: 'Store settings and role templates with all secret keys redacted.',
    },
  ];

  return (
    <SettingsWorkspaceShell
      title="Data management"
      description="Permission-gated formula-safe exports, retention schedules and database backup preparation."
      dirty={dirty && canRetention}
      saving={pending}
      onSave={() => mutate('save-retention', retention, 'Data retention policy updated.')}
      onDiscard={() => setRetention(settings.dataRetention)}
      feedback={feedback}
      error={error}
    >
      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Authorized data exports</h2>
            <p>
              All CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`)
              automatically
            </p>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {exportsList.map(ex => {
            const allowed = canAny(ex.perm);
            return (
              <div key={ex.label} className="stg-toggle-row">
                <div>
                  <strong>{ex.label}</strong>
                  <p>{ex.desc}</p>
                </div>
                {allowed ? (
                  <a
                    href={ex.href}
                    className="catalog-button"
                    style={{ minHeight: 30, fontSize: 12 }}
                  >
                    <Download size={13} /> Download
                  </a>
                ) : (
                  <span className="stg-badge" data-tone="warning">
                    <Lock size={10} /> Restricted
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Data retention policy preparation</h2>
            <p>Financial, order, payment and refund ledgers are never auto-deleted</p>
          </div>
        </div>
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Administrative activity logs (days)</span>
            <input
              type="number"
              min={30}
              max={3650}
              value={retention.activityLogDays}
              disabled={!canRetention}
              onChange={e =>
                setRetention({ ...retention, activityLogDays: Number(e.target.value) })
              }
            />
          </label>
          <label className="catalog-field">
            <span>In-app notifications retention (days)</span>
            <input
              type="number"
              min={14}
              max={365}
              value={retention.notificationDays}
              disabled={!canRetention}
              onChange={e =>
                setRetention({ ...retention, notificationDays: Number(e.target.value) })
              }
            />
          </label>
          <label className="catalog-field">
            <span>Expired staff invitations (days)</span>
            <input
              type="number"
              min={7}
              max={365}
              value={retention.expiredInvitationDays}
              disabled={!canRetention}
              onChange={e =>
                setRetention({ ...retention, expiredInvitationDays: Number(e.target.value) })
              }
            />
          </label>
          <label className="catalog-field">
            <span>Archived non-financial records (days)</span>
            <input
              type="number"
              min={90}
              max={3650}
              value={retention.archivedRecordDays}
              disabled={!canRetention}
              onChange={e =>
                setRetention({ ...retention, archivedRecordDays: Number(e.target.value) })
              }
            />
          </label>
        </div>
      </section>

      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>PostgreSQL backup & restore preparation</h2>
            <p>Production infrastructure boundary</p>
          </div>
          <span className="stg-badge" data-tone="warning">
            <Database size={11} /> Requires PostgreSQL backend
          </span>
        </div>
        <p style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>
          Automated point-in-time recovery (PITR) snapshots, encrypted off-site R2 backups, and
          verified restore rehearsals require the upcoming PostgreSQL production database. JerseyTZ
          does not claim database backups exist in local file-persistence mode and disables
          destructive browser-based restore actions.
        </p>
      </section>
    </SettingsWorkspaceShell>
  );
}
