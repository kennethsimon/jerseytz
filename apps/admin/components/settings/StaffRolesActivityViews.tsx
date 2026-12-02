'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Copy,
  Download,
  Info,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { callStaffApi, setAdminLoggedOutMarker } from '../../lib/auth/browser-client';
import type { InventoryLocation } from '../../lib/inventory/model';
import {
  activityCategories,
  effectiveInvitationStatus,
  resolveStaffPermissions,
  staffDepartments,
  staffFullName,
  type AdministrativeActivity,
  type StaffMember,
  type StaffStatus,
  type SystemSettingsState,
} from '../../lib/settings/model';
import {
  normalizePermissionsWithDependencies,
  PERMISSION_IDS,
  PERMISSION_REGISTRY,
  permissionModules,
  type GranularPermission,
  type LocationAccessMode,
  type RoleRecord,
} from '../../lib/settings/permissions';
import { PermissionGate, useCan, usePermissions } from './PermissionContext';
import { PROFILE_TABS, SettingsWorkspaceShell, useSettingsMutation } from './SettingsShell';

/* =========================================================
   MODULE B.1 — /admin/settings/staff (Staff Listing)
   ========================================================= */
export function StaffListView({
  initialSettings,
  locations,
}: {
  initialSettings: SystemSettingsState;
  locations: readonly InventoryLocation[];
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const { staff: currentStaff } = usePermissions();
  const canSuspend = useCan('staff.suspend');

  const [tab, setTab] = useState<'all' | StaffStatus>('all');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [locFilter, setLocFilter] = useState('');
  const [confirmAction, setConfirmAction] = useState<{
    member: StaffMember;
    nextStatus: StaffStatus;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');

  const roleMap = useMemo(() => new Map(settings.roles.map(r => [r.id, r])), [settings.roles]);
  const locMap = useMemo(() => new Map(locations.map(l => [l.id, l.name])), [locations]);

  const pendingInvitesCount = settings.invitations.filter(
    i => effectiveInvitationStatus(i) === 'pending',
  ).length;
  const activeCount = settings.staff.filter(s => s.status === 'active').length;
  const suspendedCount = settings.staff.filter(s => s.status === 'suspended').length;

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return settings.staff.filter(s => {
      if (tab !== 'all' && s.status !== tab) return false;
      if (roleFilter && s.roleId !== roleFilter) return false;
      if (deptFilter && s.department !== deptFilter) return false;
      if (
        locFilter &&
        s.locationAccessMode !== 'all' &&
        !s.assignedLocationIds.includes(locFilter) &&
        s.primaryLocationId !== locFilter
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${s.firstName} ${s.lastName} ${s.email} ${s.jobTitle} ${s.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [settings.staff, tab, search, roleFilter, deptFilter, locFilter]);

  async function executeConfirmedStatus() {
    if (!confirmAction) return;
    const res = await mutate(
      'staff-status',
      { staffId: confirmAction.member.id, status: confirmAction.nextStatus, reason: reasonInput },
      `Updated status for ${staffFullName(confirmAction.member)} to ${confirmAction.nextStatus}.`,
    );
    if (res.ok) {
      setConfirmAction(null);
      setReasonInput('');
    }
  }

  const toneForStatus = (st: StaffStatus) =>
    st === 'active'
      ? 'success'
      : st === 'suspended'
        ? 'danger'
        : st === 'invited'
          ? 'info'
          : undefined;

  return (
    <SettingsWorkspaceShell
      title="Staff"
      description="Manage employees and their access to JerseyTZ."
      feedback={feedback}
      error={error}
      actions={
        <>
          <Link href="/admin/settings/staff/invitations" className="catalog-button">
            Invitations ({pendingInvitesCount})
          </Link>
          <a href="/admin-api/settings?export=staff-csv" className="catalog-button">
            <Download size={13} /> Export CSV
          </a>
          <PermissionGate anyOf={['staff.invite']}>
            <Link href="/admin/settings/staff/new" className="catalog-button catalog-primary">
              <UserPlus size={14} /> Invite staff member
            </Link>
          </PermissionGate>
        </>
      }
    >
      {/* Summary Metrics */}
      <section className="inv-summary" style={{ marginBottom: 0 }}>
        <dl className="inv-stat">
          <dt>Total staff</dt>
          <dd>{settings.staff.length}</dd>
        </dl>
        <dl className="inv-stat">
          <dt>Active staff</dt>
          <dd>{activeCount}</dd>
        </dl>
        <dl className="inv-stat">
          <dt>Pending invitations</dt>
          <dd>{pendingInvitesCount}</dd>
        </dl>
        <dl className="inv-stat">
          <dt>Suspended staff</dt>
          <dd>{suspendedCount}</dd>
        </dl>
      </section>

      <section className="stg-card" style={{ padding: 0, gap: 0 }}>
        {/* Status Tabs */}
        <div className="catalog-tabs" role="tablist" aria-label="Staff status tabs">
          {(
            [
              ['all', 'All staff', settings.staff.length],
              ['active', 'Active', activeCount],
              ['invited', 'Invited', settings.staff.filter(s => s.status === 'invited').length],
              ['suspended', 'Suspended', suspendedCount],
              ['archived', 'Archived', settings.staff.filter(s => s.status === 'archived').length],
            ] as const
          ).map(([id, label, count]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {label} <span>{count}</span>
            </button>
          ))}
        </div>

        {/* Search & Filters */}
        <div className="catalog-toolbar">
          <input
            type="search"
            placeholder="Search name, email or job title…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              height: 34,
              flex: '1 1 220px',
              maxWidth: 320,
              padding: '0 10px',
              border: '1px solid #dcdce0',
              borderRadius: 6,
              fontSize: 12,
            }}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <select
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
              style={{
                height: 34,
                padding: '0 9px',
                border: '1px solid #dcdce0',
                borderRadius: 6,
                background: '#fff',
                fontSize: 12,
              }}
            >
              <option value="">All roles</option>
              {settings.roles
                .filter(r => !r.archived)
                .map(r => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
            <select
              value={deptFilter}
              onChange={e => setDeptFilter(e.target.value)}
              style={{
                height: 34,
                padding: '0 9px',
                border: '1px solid #dcdce0',
                borderRadius: 6,
                background: '#fff',
                fontSize: 12,
              }}
            >
              <option value="">All departments</option>
              {staffDepartments.map(d => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={locFilter}
              onChange={e => setLocFilter(e.target.value)}
              style={{
                height: 34,
                padding: '0 9px',
                border: '1px solid #dcdce0',
                borderRadius: 6,
                background: '#fff',
                fontSize: 12,
              }}
            >
              <option value="">All locations</option>
              {locations.map(l => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Staff Table */}
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Staff member</th>
                <th>Email address</th>
                <th>Role</th>
                <th>Department</th>
                <th>Assigned location</th>
                <th>Status</th>
                <th>Last active</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredStaff.map(member => {
                const role = roleMap.get(member.roleId);
                const locLabel =
                  member.locationAccessMode === 'all'
                    ? 'All locations'
                    : member.assignedLocationIds.map(id => locMap.get(id) ?? id).join(', ') ||
                      'Primary only';
                return (
                  <tr key={member.id}>
                    <td>
                      <Link href={`/admin/settings/staff/${member.id}`} className="catalog-link">
                        <strong>{staffFullName(member)}</strong>
                      </Link>
                      <div style={{ fontSize: 11, color: 'var(--admin-secondary)' }}>
                        {member.jobTitle}
                      </div>
                    </td>
                    <td>{member.email}</td>
                    <td>
                      <strong>{role?.name ?? member.roleId}</strong>
                      {role?.type === 'system-owner' && (
                        <span className="stg-badge" data-tone="info" style={{ marginLeft: 5 }}>
                          Owner
                        </span>
                      )}
                    </td>
                    <td>{member.department}</td>
                    <td>{locLabel}</td>
                    <td>
                      <span className="stg-badge" data-tone={toneForStatus(member.status)}>
                        {member.status}
                      </span>
                    </td>
                    <td style={{ color: 'var(--admin-secondary)', fontSize: 11.5 }}>
                      {member.lastActiveAt
                        ? member.lastActiveAt.slice(0, 10)
                        : currentStaff.mode === 'authenticated'
                          ? 'Never'
                          : 'Unrecorded (preview)'}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <Link
                          href={`/admin/settings/staff/${member.id}`}
                          className="catalog-button"
                          style={{ minHeight: 28, fontSize: 11.5 }}
                        >
                          Manage
                        </Link>
                        {canSuspend &&
                          member.status === 'active' &&
                          role?.type !== 'system-owner' && (
                            <button
                              type="button"
                              className="catalog-button catalog-text-danger"
                              style={{ minHeight: 28, fontSize: 11.5 }}
                              onClick={() => setConfirmAction({ member, nextStatus: 'suspended' })}
                            >
                              Suspend
                            </button>
                          )}
                        {canSuspend && member.status === 'suspended' && (
                          <button
                            type="button"
                            className="catalog-button"
                            style={{ minHeight: 28, fontSize: 11.5 }}
                            onClick={() => setConfirmAction({ member, nextStatus: 'active' })}
                          >
                            Reactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Confirmation Dialog for Destructive / Sensitive Status Change */}
      {confirmAction && (
        <div
          className="an-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm staff status change"
        >
          <div
            className="stg-card"
            style={{ width: 'min(440px, calc(100vw - 32px))', margin: 'auto' }}
          >
            <div className="stg-card-head">
              <h2>
                {confirmAction.nextStatus === 'suspended'
                  ? `Suspend ${staffFullName(confirmAction.member)}?`
                  : confirmAction.nextStatus === 'archived'
                    ? `Archive ${staffFullName(confirmAction.member)}?`
                    : `Reactivate ${staffFullName(confirmAction.member)}?`}
              </h2>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--admin-secondary)' }}>
              {confirmAction.nextStatus === 'suspended'
                ? 'Suspending this account immediately revokes effective permissions while preserving historical order and audit references.'
                : 'Reactivating restores the employee’s assigned role and location permissions.'}
            </p>
            <label className="catalog-field">
              <span>Audit reason (optional)</span>
              <input
                type="text"
                value={reasonInput}
                onChange={e => setReasonInput(e.target.value)}
                placeholder="e.g. Role transition or leave of absence"
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="catalog-button"
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={
                  confirmAction.nextStatus === 'suspended'
                    ? 'catalog-button catalog-danger'
                    : 'catalog-button catalog-primary'
                }
                disabled={pending}
                onClick={executeConfirmedStatus}
              >
                Confirm {confirmAction.nextStatus}
              </button>
            </div>
          </div>
        </div>
      )}
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE C.1 — /admin/settings/staff/new (Invite Staff Member)
   ========================================================= */
export function InviteStaffView({
  initialSettings,
  locations,
}: {
  initialSettings: SystemSettingsState;
  locations: readonly InventoryLocation[];
}) {
  const router = useRouter();
  const { settings, pending, error, mutate } = useSettingsMutation(initialSettings);
  const { staff: currentStaff } = usePermissions();

  const availableRoles = settings.roles.filter(
    r => !r.archived && (currentStaff.isOwner || r.type !== 'system-owner'),
  );
  const defaultRole = availableRoles.find(r => r.id === 'role-sales-rep') ?? availableRoles[0];

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState<string>(staffDepartments[1]);
  const [roleId, setRoleId] = useState<string>(defaultRole?.id ?? '');
  const [locationMode, setLocationMode] = useState<LocationAccessMode>('selected');
  const [assignedLocations, setAssignedLocations] = useState<string[]>(
    locations[0] ? [locations[0].id] : [],
  );
  const [primaryLocationId, setPrimaryLocationId] = useState<string>(locations[0]?.id ?? '');
  const [message, setMessage] = useState('');

  const selectedRole = settings.roles.find(r => r.id === roleId);
  const effectivePermissions = useMemo(
    () => normalizePermissionsWithDependencies(selectedRole?.permissions ?? []),
    [selectedRole],
  );

  function toggleLocation(id: string) {
    setAssignedLocations(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  }

  async function submitInvite() {
    const res = await mutate('invite-staff', {
      firstName,
      lastName,
      email,
      phone,
      jobTitle,
      department,
      roleId,
      locationAccessMode: locationMode,
      assignedLocationIds: locationMode === 'all' ? locations.map(l => l.id) : assignedLocations,
      primaryLocationId,
      message,
    });
    if (res.ok) {
      router.push('/admin/settings/staff/invitations');
    }
  }

  return (
    <SettingsWorkspaceShell
      title="Invite staff member"
      description="Issue a role-scoped invitation to a new JerseyTZ employee."
      error={error}
      actions={
        <Link href="/admin/settings/staff" className="catalog-button">
          ← Back to staff
        </Link>
      }
    >
      <div
        className="an-notice"
        data-tone={currentStaff.mode === 'authenticated' ? undefined : 'warn'}
      >
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          {currentStaff.mode === 'authenticated' ? (
            <>
              <strong>Cryptographic single-use invitation:</strong> Creating an invitation generates
              a 256-bit token, stores only its SHA-256 digest in PostgreSQL, enforces
              role-delegation checks, and expires after {settings.security.invitationExpiryHours}{' '}
              hours.
            </>
          ) : (
            <>
              <strong>Development preview invitation boundary:</strong> Invitations created here are
              marked as local development previews. Sign in via `/admin/login` to issue live
              PostgreSQL invitations.
            </>
          )}
        </div>
      </div>

      <div className="an-grid-main-side">
        <section className="stg-card">
          <div className="stg-card-head">
            <div>
              <h2>Recipient & employment details</h2>
              <p>Assign identity, department, role and warehouse/store scope</p>
            </div>
          </div>

          <div className="stg-grid-2">
            <label className="catalog-field">
              <span>First name *</span>
              <input
                type="text"
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                placeholder="e.g. Salim"
              />
            </label>
            <label className="catalog-field">
              <span>Last name *</span>
              <input
                type="text"
                value={lastName}
                onChange={e => setLastName(e.target.value)}
                placeholder="e.g. Mtui"
              />
            </label>
            <label className="catalog-field">
              <span>Work email address *</span>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="salim@jerseytz.co.tz"
              />
            </label>
            <label className="catalog-field">
              <span>Telephone (optional)</span>
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="0712 345 678"
              />
            </label>
            <label className="catalog-field">
              <span>Job title</span>
              <input
                type="text"
                value={jobTitle}
                onChange={e => setJobTitle(e.target.value)}
                placeholder="e.g. Dispatch Coordinator"
              />
            </label>
            <label className="catalog-field">
              <span>Department</span>
              <select value={department} onChange={e => setDepartment(e.target.value)}>
                {staffDepartments.map(d => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="stg-grid-2">
            <label className="catalog-field">
              <span>Assigned role *</span>
              <select
                value={roleId}
                onChange={e => {
                  const nextR = settings.roles.find(r => r.id === e.target.value);
                  setRoleId(e.target.value);
                  if (nextR) setLocationMode(nextR.locationScope);
                }}
              >
                {availableRoles.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="catalog-field">
              <span>Location access scope</span>
              <select
                value={locationMode}
                onChange={e => setLocationMode(e.target.value as LocationAccessMode)}
              >
                <option value="selected">Selected locations only</option>
                <option value="all">All stores & warehouses</option>
              </select>
            </label>
          </div>

          {locationMode === 'selected' && (
            <div className="catalog-field">
              <span>Permitted locations</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
                {locations.map(loc => (
                  <label key={loc.id} className="catalog-check">
                    <input
                      type="checkbox"
                      checked={assignedLocations.includes(loc.id)}
                      onChange={() => toggleLocation(loc.id)}
                    />
                    {loc.name} ({loc.type})
                  </label>
                ))}
              </div>
            </div>
          )}

          <label className="catalog-field">
            <span>Primary assigned location</span>
            <select value={primaryLocationId} onChange={e => setPrimaryLocationId(e.target.value)}>
              {locations.map(l => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>

          <label className="catalog-field">
            <span>Optional invitation message</span>
            <textarea
              rows={2}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Welcome to the JerseyTZ operations team…"
            />
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Link href="/admin/settings/staff" className="catalog-button">
              Cancel
            </Link>
            <button
              type="button"
              className="catalog-button catalog-primary"
              disabled={pending}
              onClick={submitInvite}
            >
              <Mail size={14} />{' '}
              {currentStaff.mode === 'authenticated'
                ? 'Send staff invitation'
                : 'Create preview invitation'}
            </button>
          </div>
        </section>

        {/* Live Role & Effective Permission Preview */}
        <section className="stg-card">
          <div className="stg-card-head">
            <div>
              <h2>Role & access summary</h2>
              <p>{selectedRole?.name ?? 'Select a role'}</p>
            </div>
            <span className="stg-badge" data-tone="info">
              {effectivePermissions.length} permissions
            </span>
          </div>
          <p style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>
            {selectedRole?.description}
          </p>
          <div style={{ fontSize: 11.5, color: 'var(--admin-secondary)' }}>
            <strong>Invitation validity:</strong> {settings.security.invitationExpiryHours} hours
            from creation.
          </div>
          <div
            style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: 5 }}
          >
            {effectivePermissions.map(p => (
              <code
                key={p}
                style={{
                  fontSize: 11,
                  padding: '2px 6px',
                  borderRadius: 4,
                  background: PERMISSION_REGISTRY[p]?.sensitive
                    ? 'var(--admin-amber-bg)'
                    : 'var(--admin-surface)',
                  border: '1px solid var(--admin-line)',
                }}
              >
                {p}
              </code>
            ))}
          </div>
        </section>
      </div>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE B.2 — /admin/settings/staff/[id] (Staff Profile)
   ========================================================= */
export function StaffProfileView({
  initialSettings,
  staffId,
  locations,
}: {
  initialSettings: SystemSettingsState;
  staffId: string;
  locations: readonly InventoryLocation[];
}) {
  const router = useRouter();
  const { settings, pending, feedback, error, setFeedback, setError, mutate } =
    useSettingsMutation(initialSettings);
  const { staff: currentStaff, can } = usePermissions();

  const member = settings.staff.find(s => s.id === staffId);
  const [firstName, setFirstName] = useState(member?.firstName ?? '');
  const [lastName, setLastName] = useState(member?.lastName ?? '');
  const [email, setEmail] = useState(member?.email ?? '');
  const [phone, setPhone] = useState(member?.phone ?? '');
  const [jobTitle, setJobTitle] = useState(member?.jobTitle ?? '');
  const [department, setDepartment] = useState(member?.department ?? 'Operations');
  const [roleId, setRoleId] = useState(member?.roleId ?? '');
  const [locationMode, setLocationMode] = useState<LocationAccessMode>(
    member?.locationAccessMode ?? 'all',
  );
  const [assignedLocs, setAssignedLocs] = useState<string[]>(member?.assignedLocationIds ?? []);
  const [primaryLoc, setPrimaryLoc] = useState(member?.primaryLocationId ?? '');
  const [confirmNextStatus, setConfirmNextStatus] = useState<StaffStatus | null>(null);
  const [liveSessions, setLiveSessions] = useState<
    Array<{
      id: string;
      ipAddress: string | null;
      userAgent: string | null;
      lastSeenAt: string;
      idleExpiresAt: string;
      current: boolean;
    }>
  >([]);
  const [mfaResetOpen, setMfaResetOpen] = useState(false);
  const [adminPasswordForMfaReset, setAdminPasswordForMfaReset] = useState('');
  const [mfaResetReason, setMfaResetReason] = useState('');
  const [secBusy, setSecBusy] = useState(false);

  useEffect(() => {
    if (currentStaff.mode !== 'authenticated' || !member) return;
    let active = true;
    void callStaffApi<{
      sessions: Array<{
        id: string;
        ipAddress: string | null;
        userAgent: string | null;
        lastSeenAt: string;
        idleExpiresAt: string;
        current: boolean;
      }>;
    }>(`/admin/staff/${member.id}/sessions`).then(res => {
      if (active && res.ok && res.data?.sessions) {
        setLiveSessions(res.data.sessions);
      }
    });
    return () => {
      active = false;
    };
  }, [currentStaff.mode, member]);

  if (!member) {
    return (
      <SettingsWorkspaceShell
        title="Staff member not found"
        description="The requested employee record does not exist."
      >
        <div className="stg-card">
          <Link href="/admin/settings/staff" className="catalog-link">
            ← Return to Staff directory
          </Link>
        </div>
      </SettingsWorkspaceShell>
    );
  }

  const isSelf = currentStaff.staffId === member.id;
  const canEdit = can('staff.update');
  const canSuspend = can('staff.suspend');
  const effectivePerms = [...resolveStaffPermissions(member, settings.roles)];
  const recordedActivity = settings.activities
    .filter(a => a.actorId === member.id || a.resourceId === member.id)
    .slice(0, 15);

  const dirty =
    firstName !== member.firstName ||
    lastName !== member.lastName ||
    email !== member.email ||
    phone !== member.phone ||
    jobTitle !== member.jobTitle ||
    department !== member.department ||
    roleId !== member.roleId ||
    locationMode !== member.locationAccessMode ||
    primaryLoc !== member.primaryLocationId ||
    JSON.stringify(assignedLocs) !== JSON.stringify(member.assignedLocationIds);

  async function saveMember() {
    await mutate(
      'update-staff',
      {
        staffId: member!.id,
        firstName,
        lastName,
        email,
        phone,
        jobTitle,
        department,
        ...(isSelf
          ? {}
          : {
              roleId,
              locationAccessMode: locationMode,
              assignedLocationIds: assignedLocs,
              primaryLocationId: primaryLoc,
            }),
      },
      'Staff profile updated.',
    );
  }

  async function applyStatusChange(next: StaffStatus) {
    const res = await mutate(
      'staff-status',
      { staffId: member!.id, status: next },
      `Account marked ${next}.`,
    );
    if (res.ok) setConfirmNextStatus(null);
  }

  return (
    <SettingsWorkspaceShell
      title={staffFullName(member)}
      description={`${member.jobTitle} · ${member.department}`}
      dirty={dirty && canEdit}
      saving={pending}
      onSave={saveMember}
      feedback={feedback}
      error={error}
      actions={
        <>
          <Link href="/admin/settings/staff" className="catalog-button">
            ← Staff list
          </Link>
          {canSuspend && !isSelf && member.status === 'active' && (
            <button
              type="button"
              className="catalog-button catalog-text-danger"
              onClick={() => setConfirmNextStatus('suspended')}
            >
              Suspend access
            </button>
          )}
          {canSuspend && member.status === 'suspended' && (
            <button
              type="button"
              className="catalog-button"
              onClick={() => applyStatusChange('active')}
            >
              Reactivate access
            </button>
          )}
          {canSuspend && !isSelf && member.status !== 'archived' && (
            <button
              type="button"
              className="catalog-button"
              onClick={() => setConfirmNextStatus('archived')}
            >
              Archive
            </button>
          )}
        </>
      }
    >
      <div className="an-grid-main-side">
        <div style={{ display: 'grid', gap: 16 }}>
          <section className="stg-card">
            <div className="stg-card-head">
              <div>
                <h2>Personal & employment configuration</h2>
                <p>
                  Account created {member.createdAt.slice(0, 10)} · Status:{' '}
                  <strong>{member.status}</strong>
                </p>
              </div>
            </div>

            <div className="stg-grid-2">
              <label className="catalog-field">
                <span>First name</span>
                <input
                  type="text"
                  value={firstName}
                  disabled={!canEdit}
                  onChange={e => setFirstName(e.target.value)}
                />
              </label>
              <label className="catalog-field">
                <span>Last name</span>
                <input
                  type="text"
                  value={lastName}
                  disabled={!canEdit}
                  onChange={e => setLastName(e.target.value)}
                />
              </label>
              <label className="catalog-field">
                <span>Email address</span>
                <input
                  type="email"
                  value={email}
                  disabled={!canEdit}
                  onChange={e => setEmail(e.target.value)}
                />
              </label>
              <label className="catalog-field">
                <span>Telephone</span>
                <input
                  type="tel"
                  value={phone}
                  disabled={!canEdit}
                  onChange={e => setPhone(e.target.value)}
                />
              </label>
              <label className="catalog-field">
                <span>Job title</span>
                <input
                  type="text"
                  value={jobTitle}
                  disabled={!canEdit}
                  onChange={e => setJobTitle(e.target.value)}
                />
              </label>
              <label className="catalog-field">
                <span>Department</span>
                <select
                  value={department}
                  disabled={!canEdit}
                  onChange={e => setDepartment(e.target.value)}
                >
                  {staffDepartments.map(d => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="stg-grid-2">
              <label className="catalog-field">
                <span>Assigned role {isSelf ? '(cannot self-change)' : ''}</span>
                <select
                  value={roleId}
                  disabled={!canEdit || isSelf}
                  onChange={e => setRoleId(e.target.value)}
                >
                  {settings.roles
                    .filter(r => !r.archived)
                    .map(r => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="catalog-field">
                <span>Location access mode</span>
                <select
                  value={locationMode}
                  disabled={!canEdit || isSelf}
                  onChange={e => setLocationMode(e.target.value as LocationAccessMode)}
                >
                  <option value="all">All locations</option>
                  <option value="selected">Selected locations only</option>
                </select>
              </label>
            </div>

            {locationMode === 'selected' && (
              <div className="catalog-field">
                <span>Assigned stores & warehouses</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {locations.map(loc => (
                    <label key={loc.id} className="catalog-check">
                      <input
                        type="checkbox"
                        disabled={!canEdit || isSelf}
                        checked={assignedLocs.includes(loc.id)}
                        onChange={() =>
                          setAssignedLocs(prev =>
                            prev.includes(loc.id)
                              ? prev.filter(x => x !== loc.id)
                              : [...prev, loc.id],
                          )
                        }
                      />
                      {loc.name}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <label className="catalog-field">
              <span>Primary store / warehouse</span>
              <select
                value={primaryLoc}
                disabled={!canEdit || isSelf}
                onChange={e => setPrimaryLoc(e.target.value)}
              >
                {locations.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          </section>

          {/* Recorded Activity Section */}
          <section className="stg-card">
            <div className="stg-card-head">
              <div>
                <h2>Recorded administrative activity</h2>
                <p>
                  Only verified recorded events are shown (no fabricated login timestamps, IP
                  addresses or device records).
                </p>
              </div>
            </div>
            {recordedActivity.length === 0 ? (
              <div className="an-empty">
                <strong>No administrative events recorded yet for this staff member</strong>
                <span>
                  Actions performed by or on this employee will appear here automatically.
                </span>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="catalog-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Action</th>
                      <th>Description</th>
                      <th>Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recordedActivity.map(act => (
                      <tr key={act.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {act.at.slice(0, 16).replace('T', ' ')}
                        </td>
                        <td>
                          <code>{act.action}</code>
                        </td>
                        <td>{act.description}</td>
                        <td>
                          <span
                            className="stg-badge"
                            data-tone={act.outcome === 'success' ? 'success' : 'danger'}
                          >
                            {act.outcome}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Effective Permissions & Security Sidebar */}
        <div style={{ display: 'grid', gap: 16 }}>
          <section className="stg-card">
            <div className="stg-card-head">
              <div>
                <h2>Effective permissions ({effectivePerms.length})</h2>
                <p>
                  {member.status === 'active'
                    ? 'Resolved across active roles & dependencies'
                    : '0 active permissions while non-active'}
                </p>
              </div>
            </div>
            <div
              style={{
                maxHeight: 340,
                overflowY: 'auto',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 5,
              }}
            >
              {effectivePerms.map(p => (
                <code
                  key={p}
                  style={{
                    fontSize: 11,
                    padding: '2px 6px',
                    borderRadius: 4,
                    background: 'var(--admin-surface)',
                    border: '1px solid var(--admin-line)',
                  }}
                >
                  {p}
                </code>
              ))}
              {effectivePerms.length === 0 && (
                <span style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>
                  No active permissions granted.
                </span>
              )}
            </div>
          </section>

          <section className="stg-card">
            <div className="stg-card-head">
              <div>
                <h2>Security & session status</h2>
              </div>
            </div>
            <p style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>
              MFA status: <strong>{member.mfaEnrolled ? 'Enrolled (TOTP)' : 'Not enrolled'}</strong>
            </p>
            {currentStaff.mode === 'authenticated' ? (
              <div style={{ display: 'grid', gap: 10 }}>
                <div style={{ fontSize: 12, color: 'var(--admin-secondary)' }}>
                  Active sessions: <strong>{liveSessions.length}</strong>
                </div>
                {liveSessions.map(sess => (
                  <div
                    key={sess.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: '1px solid var(--admin-line)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 11.5,
                    }}
                  >
                    <div>
                      <strong>
                        {sess.current
                          ? 'Current session'
                          : sess.ipAddress || 'Administrative session'}
                      </strong>
                      <div style={{ color: 'var(--admin-secondary)' }}>
                        Last active {sess.lastSeenAt.slice(0, 16).replace('T', ' ')}
                      </div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        className="catalog-button catalog-text-danger"
                        style={{ minHeight: 26, fontSize: 11 }}
                        disabled={secBusy}
                        onClick={async () => {
                          setSecBusy(true);
                          const res = await callStaffApi(
                            `/admin/staff/${member.id}/sessions/${sess.id}`,
                            {
                              method: 'DELETE',
                            },
                          );
                          setSecBusy(false);
                          if (res.ok) {
                            setLiveSessions(prev => prev.filter(s => s.id !== sess.id));
                            setFeedback('Revoked staff session.');
                            if (sess.current) {
                              setAdminLoggedOutMarker();
                              router.replace('/admin/login');
                            }
                          } else {
                            setError(res.errorMessage || 'Unable to revoke session.');
                          }
                        }}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {canEdit && liveSessions.length > 0 && (
                    <button
                      type="button"
                      className="catalog-button"
                      style={{ minHeight: 28, fontSize: 11.5 }}
                      disabled={secBusy}
                      onClick={async () => {
                        setSecBusy(true);
                        const res = await callStaffApi(
                          `/admin/staff/${member.id}/sessions/revoke-all`,
                          {
                            method: 'POST',
                            body: {},
                          },
                        );
                        setSecBusy(false);
                        if (res.ok) {
                          setLiveSessions([]);
                          setFeedback('Revoked all active sessions for this staff member.');
                          if (isSelf) {
                            setAdminLoggedOutMarker();
                            router.replace('/admin/login');
                          }
                        } else {
                          setError(res.errorMessage || 'Unable to revoke sessions.');
                        }
                      }}
                    >
                      Revoke all sessions
                    </button>
                  )}
                  {can('security.manage') && member.mfaEnrolled && !isSelf && (
                    <button
                      type="button"
                      className="catalog-button catalog-text-danger"
                      style={{ minHeight: 28, fontSize: 11.5 }}
                      onClick={() => setMfaResetOpen(v => !v)}
                    >
                      Reset MFA
                    </button>
                  )}
                </div>
                {mfaResetOpen && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      border: '1px solid var(--admin-line)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 12 }}>
                      Confirm MFA reset (requires your password)
                    </strong>
                    <input
                      type="password"
                      placeholder="Your current password"
                      value={adminPasswordForMfaReset}
                      onChange={e => setAdminPasswordForMfaReset(e.target.value)}
                      style={{
                        height: 32,
                        padding: '0 8px',
                        border: '1px solid var(--admin-line)',
                        borderRadius: 5,
                        fontSize: 12,
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Audit reason (optional)"
                      value={mfaResetReason}
                      onChange={e => setMfaResetReason(e.target.value)}
                      style={{
                        height: 32,
                        padding: '0 8px',
                        border: '1px solid var(--admin-line)',
                        borderRadius: 5,
                        fontSize: 12,
                      }}
                    />
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="catalog-button"
                        style={{ minHeight: 28 }}
                        onClick={() => setMfaResetOpen(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="catalog-button catalog-danger"
                        style={{ minHeight: 28 }}
                        disabled={secBusy || !adminPasswordForMfaReset}
                        onClick={async () => {
                          setSecBusy(true);
                          const res = await callStaffApi('/admin/security/mfa/reset', {
                            method: 'POST',
                            body: {
                              staffId: member.id,
                              currentPassword: adminPasswordForMfaReset,
                              reason: mfaResetReason || undefined,
                            },
                          });
                          setSecBusy(false);
                          if (res.ok) {
                            setMfaResetOpen(false);
                            setAdminPasswordForMfaReset('');
                            setMfaResetReason('');
                            setLiveSessions([]);
                            setFeedback('MFA reset completed and active sessions revoked.');
                            router.refresh();
                          } else {
                            setError(res.errorMessage || 'Unable to reset MFA.');
                          }
                        }}
                      >
                        Confirm MFA reset
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ fontSize: 11.5, color: 'var(--admin-muted)' }}>
                Sign in via `/admin/login` to inspect and revoke live PostgreSQL staff sessions.
              </p>
            )}
          </section>
        </div>
      </div>

      {confirmNextStatus && (
        <div className="an-drawer-backdrop" role="dialog" aria-modal="true">
          <div
            className="stg-card"
            style={{ width: 'min(420px, calc(100vw - 32px))', margin: 'auto' }}
          >
            <h2>
              Confirm {confirmNextStatus} for {staffFullName(member)}?
            </h2>
            <p style={{ fontSize: 12.5, color: 'var(--admin-secondary)' }}>
              Archiving or suspending preserves all historical order, inventory and audit
              attributions while revoking active access.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="catalog-button"
                onClick={() => setConfirmNextStatus(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="catalog-button catalog-danger"
                disabled={pending}
                onClick={() => applyStatusChange(confirmNextStatus)}
              >
                Confirm {confirmNextStatus}
              </button>
            </div>
          </div>
        </div>
      )}
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE C.2 — /admin/settings/staff/invitations
   ========================================================= */
export function StaffInvitationsView({
  initialSettings,
  locations,
}: {
  initialSettings: SystemSettingsState;
  locations: readonly InventoryLocation[];
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const { staff: currentStaff } = usePermissions();
  const canInvite = useCan('staff.invite');
  const roleMap = new Map(settings.roles.map(r => [r.id, r.name]));
  const locMap = new Map(locations.map(l => [l.id, l.name]));

  return (
    <SettingsWorkspaceShell
      title="Staff invitations"
      description="Track pending, accepted, expired and revoked employee invitations."
      feedback={feedback}
      error={error}
      actions={
        <>
          <Link href="/admin/settings/staff" className="catalog-button">
            ← Staff directory
          </Link>
          {canInvite && (
            <Link href="/admin/settings/staff/new" className="catalog-button catalog-primary">
              <Plus size={14} /> New invitation
            </Link>
          )}
        </>
      }
    >
      <div className="an-notice">
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          {currentStaff.mode === 'authenticated' ? (
            <>
              <strong>Cryptographic single-use invitations:</strong> Invitations use 256-bit CSPRNG
              tokens, SHA-256 hashed PostgreSQL storage, atomic single-use acceptance at{' '}
              <code>/admin/accept-invite</code>, and {settings.security.invitationExpiryHours}h
              expiration.
            </>
          ) : (
            <>
              <strong>Preview invitation notice:</strong> Sign in via <code>/admin/login</code> to
              issue and track live PostgreSQL staff invitations.
            </>
          )}
        </div>
      </div>

      <section className="stg-card">
        {settings.invitations.length === 0 ? (
          <div className="an-empty">
            <strong>No staff invitations recorded yet</strong>
            <span>Click “New invitation” to prepare a role-scoped invitation preview.</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Recipient</th>
                  <th>Assigned role</th>
                  <th>Location</th>
                  <th>Invited</th>
                  <th>Expires</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {settings.invitations.map(inv => {
                  const eff = effectiveInvitationStatus(inv);
                  return (
                    <tr key={inv.id}>
                      <td style={{ fontFamily: 'monospace', fontSize: 11.5 }}>{inv.reference}</td>
                      <td>
                        <strong>
                          {inv.firstName} {inv.lastName}
                        </strong>
                        <div style={{ fontSize: 11, color: 'var(--admin-secondary)' }}>
                          {inv.email}
                        </div>
                      </td>
                      <td>{roleMap.get(inv.roleId) ?? inv.roleId}</td>
                      <td>
                        {inv.locationAccessMode === 'all'
                          ? 'All locations'
                          : (locMap.get(inv.primaryLocationId) ?? inv.primaryLocationId)}
                      </td>
                      <td>{inv.createdAt.slice(0, 10)}</td>
                      <td>{inv.expiresAt.slice(0, 16).replace('T', ' ')}</td>
                      <td>
                        <span
                          className="stg-badge"
                          data-tone={
                            eff === 'accepted' ? 'success' : eff === 'pending' ? 'info' : 'warning'
                          }
                        >
                          {currentStaff.mode === 'authenticated' ? eff : `${eff} (preview)`}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {canInvite && eff === 'pending' && (
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            {currentStaff.mode !== 'authenticated' && (
                              <button
                                type="button"
                                className="catalog-button"
                                style={{ minHeight: 28, fontSize: 11.5 }}
                                disabled={pending}
                                onClick={() =>
                                  mutate(
                                    'accept-invitation-preview',
                                    { invitationId: inv.id },
                                    `Activated preview staff account for ${inv.email}.`,
                                  )
                                }
                              >
                                Activate preview
                              </button>
                            )}
                            <button
                              type="button"
                              className="catalog-button"
                              style={{ minHeight: 28, fontSize: 11.5 }}
                              disabled={pending}
                              onClick={() =>
                                mutate(
                                  'resend-invitation',
                                  { invitationId: inv.id },
                                  `Renewed expiration for ${inv.email}.`,
                                )
                              }
                            >
                              <RefreshCw size={12} /> Renew
                            </button>
                            <button
                              type="button"
                              className="catalog-button catalog-text-danger"
                              style={{ minHeight: 28, fontSize: 11.5 }}
                              disabled={pending}
                              onClick={() =>
                                mutate(
                                  'revoke-invitation',
                                  { invitationId: inv.id },
                                  `Revoked invitation ${inv.reference}.`,
                                )
                              }
                            >
                              Revoke
                            </button>
                          </div>
                        )}
                        {canInvite && eff === 'expired' && (
                          <button
                            type="button"
                            className="catalog-button"
                            style={{ minHeight: 28, fontSize: 11.5 }}
                            disabled={pending}
                            onClick={() =>
                              mutate(
                                'resend-invitation',
                                { invitationId: inv.id },
                                `Re-issued invitation ${inv.reference}.`,
                              )
                            }
                          >
                            Re-issue
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE D.1 — /admin/settings/roles (Roles Listing)
   ========================================================= */
export function RolesListView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const router = useRouter();
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('roles.manage');
  const [confirmRoleAction, setConfirmRoleAction] = useState<{
    role: RoleRecord;
    mode: 'archive' | 'delete';
  } | null>(null);

  const activeStaffByRole = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of settings.staff) {
      if (s.status === 'archived') continue;
      counts.set(s.roleId, (counts.get(s.roleId) ?? 0) + 1);
      for (const add of s.additionalRoleIds) {
        counts.set(add, (counts.get(add) ?? 0) + 1);
      }
    }
    return counts;
  }, [settings.staff]);

  async function duplicate(roleId: string) {
    const res = await mutate('duplicate-role', { roleId }, 'Duplicated role template.');
    if (res.ok && res.meta?.role) {
      const created = res.meta.role as RoleRecord;
      router.push(`/admin/settings/roles/${created.id}`);
    }
  }

  async function runConfirmedRoleRemoval() {
    if (!confirmRoleAction) return;
    const res = await mutate(
      'delete-or-archive-role',
      { roleId: confirmRoleAction.role.id, mode: confirmRoleAction.mode },
      `${confirmRoleAction.mode === 'delete' ? 'Deleted' : 'Archived'} role ${confirmRoleAction.role.name}.`,
    );
    if (res.ok) setConfirmRoleAction(null);
  }

  return (
    <SettingsWorkspaceShell
      title="Roles"
      description="Configure protected system roles, default operational templates and custom least-privilege roles."
      feedback={feedback}
      error={error}
      actions={
        <>
          <Link href="/admin/settings/permissions" className="catalog-button">
            Permission registry ({PERMISSION_IDS.length})
          </Link>
          {canManage && (
            <Link href="/admin/settings/roles/new" className="catalog-button catalog-primary">
              <Plus size={14} /> Create custom role
            </Link>
          )}
        </>
      }
    >
      <section className="stg-card">
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Role name</th>
                <th>Type</th>
                <th>Location scope</th>
                <th style={{ textAlign: 'right' }}>Assigned staff</th>
                <th style={{ textAlign: 'right' }}>Permissions</th>
                <th>Updated</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {settings.roles
                .filter(r => !r.archived)
                .map(role => {
                  const staffCount = activeStaffByRole.get(role.id) ?? 0;
                  return (
                    <tr key={role.id}>
                      <td>
                        <Link href={`/admin/settings/roles/${role.id}`} className="catalog-link">
                          <strong>{role.name}</strong>
                        </Link>
                        <div style={{ fontSize: 11.5, color: 'var(--admin-secondary)' }}>
                          {role.description}
                        </div>
                      </td>
                      <td>
                        <span
                          className="stg-badge"
                          data-tone={
                            role.type === 'system-owner'
                              ? 'info'
                              : role.protected
                                ? 'warning'
                                : undefined
                          }
                        >
                          {role.type === 'system-owner'
                            ? 'Protected Owner'
                            : role.type === 'default-template'
                              ? 'Default template'
                              : 'Custom role'}
                        </span>
                      </td>
                      <td>
                        {role.locationScope === 'all' ? 'All locations' : 'Assigned locations'}
                      </td>
                      <td style={{ textAlign: 'right' }}>{staffCount}</td>
                      <td style={{ textAlign: 'right' }}>{role.permissions.length}</td>
                      <td>{role.updatedAt.slice(0, 10)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <Link
                            href={`/admin/settings/roles/${role.id}`}
                            className="catalog-button"
                            style={{ minHeight: 28, fontSize: 11.5 }}
                          >
                            {role.type === 'system-owner' || !canManage ? 'Inspect' : 'Edit'}
                          </Link>
                          {canManage && (
                            <button
                              type="button"
                              className="catalog-button"
                              style={{ minHeight: 28 }}
                              disabled={pending}
                              onClick={() => duplicate(role.id)}
                              title="Duplicate role"
                            >
                              <Copy size={12} />
                            </button>
                          )}
                          {canManage &&
                            !role.protected &&
                            role.type === 'custom' &&
                            staffCount === 0 && (
                              <button
                                type="button"
                                className="catalog-button catalog-text-danger"
                                style={{ minHeight: 28 }}
                                disabled={pending}
                                onClick={() => setConfirmRoleAction({ role, mode: 'delete' })}
                                title="Delete unused custom role"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      {confirmRoleAction && (
        <div className="an-drawer-backdrop" role="dialog" aria-modal="true">
          <div
            className="stg-card"
            style={{ width: 'min(420px, calc(100vw - 32px))', margin: 'auto' }}
          >
            <h2>Delete custom role “{confirmRoleAction.role.name}”?</h2>
            <p style={{ fontSize: 12.5, color: 'var(--admin-secondary)' }}>
              This custom role has 0 assigned staff members and can be safely removed.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="catalog-button"
                onClick={() => setConfirmRoleAction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="catalog-button catalog-danger"
                disabled={pending}
                onClick={runConfirmedRoleRemoval}
              >
                Delete role
              </button>
            </div>
          </div>
        </div>
      )}
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE D.2 — /admin/settings/roles/new & /admin/settings/roles/[id]
   ========================================================= */
export function RoleEditorView({
  initialSettings,
  roleId,
}: {
  initialSettings: SystemSettingsState;
  roleId?: string;
}) {
  const router = useRouter();
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('roles.manage');

  const existing = roleId ? settings.roles.find(r => r.id === roleId) : undefined;
  const isReadOnly = !canManage || existing?.type === 'system-owner';

  // Least-privilege default: new custom roles start with ZERO permissions selected!
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [locationScope, setLocationScope] = useState<LocationAccessMode>(
    existing?.locationScope ?? 'selected',
  );
  const [selectedPerms, setSelectedPerms] = useState<GranularPermission[]>(
    existing?.permissions ?? [],
  );
  const [permSearch, setPermSearch] = useState('');

  const dirty = existing
    ? name !== existing.name ||
      description !== existing.description ||
      locationScope !== existing.locationScope ||
      JSON.stringify(selectedPerms) !== JSON.stringify(existing.permissions)
    : Boolean(name.trim() || description.trim() || selectedPerms.length > 0);

  function togglePerm(perm: GranularPermission) {
    if (isReadOnly) return;
    setSelectedPerms(prev => {
      if (prev.includes(perm)) {
        // Also uncheck downstream permissions that depend on `perm`
        return prev.filter(p => p !== perm && !PERMISSION_REGISTRY[p].dependsOn.includes(perm));
      }
      return normalizePermissionsWithDependencies([...prev, perm]);
    });
  }

  function copyFromRole(srcId: string) {
    const src = settings.roles.find(r => r.id === srcId);
    if (!src) return;
    setSelectedPerms([...src.permissions]);
    setLocationScope(src.locationScope);
  }

  async function handleSave() {
    const res = await mutate(
      'save-role',
      { id: existing?.id, name, description, locationScope, permissions: selectedPerms },
      existing ? `Updated role "${name}".` : `Created role "${name}".`,
    );
    if (res.ok && !existing && res.meta?.role) {
      const created = res.meta.role as RoleRecord;
      router.push(`/admin/settings/roles/${created.id}`);
    }
  }

  const sensitiveSelected = selectedPerms.filter(p => PERMISSION_REGISTRY[p]?.sensitive);

  return (
    <SettingsWorkspaceShell
      title={existing ? `Role · ${existing.name}` : 'Create custom role'}
      description={
        existing?.type === 'system-owner'
          ? 'Protected Store Owner role — holds full store governance and cannot be stripped.'
          : 'Configure granular module permissions with automatic dependency resolution and least-privilege defaults.'
      }
      dirty={dirty && !isReadOnly}
      saving={pending}
      onSave={handleSave}
      feedback={feedback}
      error={error}
      actions={
        <Link href="/admin/settings/roles" className="catalog-button">
          ← All roles
        </Link>
      }
    >
      <section className="stg-card">
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Role name *</span>
            <input
              type="text"
              value={name}
              disabled={isReadOnly}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Regional Warehouse Supervisor"
            />
          </label>
          <label className="catalog-field">
            <span>Default location scope</span>
            <select
              value={locationScope}
              disabled={isReadOnly}
              onChange={e => setLocationScope(e.target.value as LocationAccessMode)}
            >
              <option value="selected">Selected assigned locations only (recommended)</option>
              <option value="all">All stores & warehouses</option>
            </select>
          </label>
        </div>

        <label className="catalog-field">
          <span>Role description</span>
          <input
            type="text"
            value={description}
            disabled={isReadOnly}
            onChange={e => setDescription(e.target.value)}
            placeholder="Summarize operational responsibilities…"
          />
        </label>

        {!isReadOnly && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              paddingTop: 4,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <select
                defaultValue=""
                onChange={e => {
                  if (e.target.value) copyFromRole(e.target.value);
                }}
                style={{
                  height: 32,
                  padding: '0 9px',
                  border: '1px solid #dcdce0',
                  borderRadius: 6,
                  background: '#fff',
                  fontSize: 12,
                }}
              >
                <option value="">Copy permissions from existing role…</option>
                {settings.roles
                  .filter(r => !r.archived && r.type !== 'system-owner')
                  .map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.permissions.length})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="catalog-button"
                style={{ minHeight: 32 }}
                onClick={() => setSelectedPerms([...PERMISSION_IDS])}
              >
                Select all
              </button>
              <button
                type="button"
                className="catalog-button"
                style={{ minHeight: 32 }}
                onClick={() => setSelectedPerms([])}
              >
                Clear all (least privilege)
              </button>
            </div>

            <input
              type="search"
              placeholder="Search permissions…"
              value={permSearch}
              onChange={e => setPermSearch(e.target.value)}
              style={{
                height: 32,
                width: 210,
                padding: '0 9px',
                border: '1px solid #dcdce0',
                borderRadius: 6,
                fontSize: 12,
              }}
            />
          </div>
        )}
      </section>

      {sensitiveSelected.length > 0 && (
        <div className="an-notice" data-tone="warn">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>{sensitiveSelected.length} sensitive permission(s) granted:</strong> Includes
            capabilities affecting pricing, supplier unit costs, refunds, reconciliations, customer
            exports, staff roles, or store availability. Grant only to verified trusted staff.
          </div>
        </div>
      )}

      {/* Module Permission Matrix */}
      <div style={{ display: 'grid', gap: 12 }}>
        {permissionModules.map(([modId, modLabel]) => {
          const q = permSearch.trim().toLowerCase();
          const modPerms = PERMISSION_IDS.map(id => PERMISSION_REGISTRY[id])
            .filter(p => p.module === modId)
            .filter(
              p =>
                !q ||
                p.id.includes(q) ||
                p.label.toLowerCase().includes(q) ||
                p.description.toLowerCase().includes(q),
            );
          if (!modPerms.length) return null;

          const selectedInMod = modPerms.filter(p => selectedPerms.includes(p.id)).length;
          return (
            <section key={modId} className="stg-perm-group">
              <div className="stg-perm-group-head">
                <div>
                  <strong style={{ fontSize: 13 }}>{modLabel}</strong>
                  <span style={{ marginLeft: 8, fontSize: 11.5, color: 'var(--admin-secondary)' }}>
                    {selectedInMod} of {modPerms.length} selected
                  </span>
                </div>
                {!isReadOnly && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="catalog-button"
                      style={{ minHeight: 26, fontSize: 11 }}
                      onClick={() =>
                        setSelectedPerms(prev =>
                          normalizePermissionsWithDependencies([
                            ...prev,
                            ...modPerms.map(m => m.id),
                          ]),
                        )
                      }
                    >
                      Enable module
                    </button>
                    <button
                      type="button"
                      className="catalog-button"
                      style={{ minHeight: 26, fontSize: 11 }}
                      onClick={() => {
                        const modSet = new Set(modPerms.map(m => m.id));
                        setSelectedPerms(prev => prev.filter(p => !modSet.has(p)));
                      }}
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="stg-perm-list">
                {modPerms.map(perm => {
                  const checked = selectedPerms.includes(perm.id);
                  return (
                    <label
                      key={perm.id}
                      className="stg-perm-item"
                      style={{ cursor: isReadOnly ? 'default' : 'pointer' }}
                    >
                      <div style={{ display: 'grid', gap: 3 }}>
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <strong>{perm.label}</strong>
                          <code style={{ fontSize: 11, color: 'var(--admin-secondary)' }}>
                            {perm.id}
                          </code>
                          <span className="stg-badge">{perm.action}</span>
                          {perm.sensitive && (
                            <span className="stg-badge" data-tone="warning">
                              <Lock size={10} /> Sensitive
                            </span>
                          )}
                        </div>
                        <span style={{ color: 'var(--admin-secondary)', fontSize: 11.5 }}>
                          {perm.description}
                        </span>
                        {perm.sensitiveConsequence && (
                          <span style={{ color: 'var(--admin-amber)', fontSize: 11 }}>
                            Impact: {perm.sensitiveConsequence}
                          </span>
                        )}
                        {perm.dependsOn.length > 0 && (
                          <span style={{ color: 'var(--admin-muted)', fontSize: 11 }}>
                            Requires: {perm.dependsOn.join(', ')}
                          </span>
                        )}
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isReadOnly}
                        onChange={() => togglePerm(perm.id)}
                        style={{
                          width: 16,
                          height: 16,
                          marginTop: 2,
                          accentColor: 'var(--admin-ink)',
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE E — /admin/settings/permissions (Permission Registry)
   ========================================================= */
export function PermissionRegistryView() {
  const [query, setQuery] = useState('');
  const [sensitiveOnly, setSensitiveOnly] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PERMISSION_IDS.map(id => PERMISSION_REGISTRY[id]).filter(p => {
      if (sensitiveOnly && !p.sensitive) return false;
      if (q && !p.id.includes(q) && !p.label.toLowerCase().includes(q) && !p.module.includes(q))
        return false;
      return true;
    });
  }, [query, sensitiveOnly]);

  return (
    <SettingsWorkspaceShell
      title="Permission registry"
      description="Canonical typed permission definitions, upstream dependencies and sensitive capability classifications."
      actions={
        <Link href="/admin/settings/roles" className="catalog-button">
          Manage roles →
        </Link>
      }
    >
      <section className="stg-card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <input
            type="search"
            placeholder="Filter by identifier, module or label…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{
              height: 34,
              width: 260,
              padding: '0 10px',
              border: '1px solid #dcdce0',
              borderRadius: 6,
              fontSize: 12,
            }}
          />
          <label className="catalog-check">
            <input
              type="checkbox"
              checked={sensitiveOnly}
              onChange={e => setSensitiveOnly(e.target.checked)}
            />
            Show sensitive permissions only (
            {PERMISSION_IDS.filter(id => PERMISSION_REGISTRY[id].sensitive).length})
          </label>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Identifier</th>
                <th>Module</th>
                <th>Capability</th>
                <th>Action</th>
                <th>Dependencies</th>
                <th>Sensitivity</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(p => (
                <tr key={p.id}>
                  <td>
                    <code>{p.id}</code>
                  </td>
                  <td style={{ textTransform: 'capitalize' }}>{p.module}</td>
                  <td>
                    <strong>{p.label}</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--admin-secondary)' }}>
                      {p.description}
                    </div>
                  </td>
                  <td>
                    <span className="stg-badge">{p.action}</span>
                  </td>
                  <td style={{ fontSize: 11.5, color: 'var(--admin-secondary)' }}>
                    {p.dependsOn.length ? p.dependsOn.join(', ') : '—'}
                  </td>
                  <td>
                    {p.sensitive ? (
                      <span
                        className="stg-badge"
                        data-tone="warning"
                        title={p.sensitiveConsequence}
                      >
                        Sensitive
                      </span>
                    ) : (
                      <span style={{ color: 'var(--admin-muted)', fontSize: 11.5 }}>Standard</span>
                    )}
                  </td>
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
   MODULE G — /admin/settings/activity (Administrative Activity Logs)
   ========================================================= */
export function ActivityLogView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const { staff: currentStaff } = usePermissions();
  const [actorFilter, setActorFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<AdministrativeActivity | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialSettings.activities.filter(a => {
      if (actorFilter && a.actorId !== actorFilter) return false;
      if (catFilter && a.category !== catFilter) return false;
      if (outcomeFilter && a.outcome !== outcomeFilter) return false;
      if (q) {
        const hay =
          `${a.reference} ${a.action} ${a.resourceLabel} ${a.resourceId} ${a.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialSettings.activities, actorFilter, catFilter, outcomeFilter, search]);

  return (
    <SettingsWorkspaceShell
      title="Administrative activity logs"
      description="Redacted operational audit log of staff, role, security and store configuration changes."
    >
      <div className="an-notice">
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          {currentStaff.mode === 'authenticated' ? (
            <>
              <strong>Append-only PostgreSQL security audit ledger:</strong> Events below are read
              directly from <code>security_audit_events</code> with correlation request IDs, actor
              attribution, outcomes, and automatic secret redaction.
            </>
          ) : (
            <>
              <strong>Audit log integrity boundary:</strong> Only real actions performed in this
              workspace are recorded — zero historical activity is invented. Sign in via{' '}
              <code>/admin/login</code> to view the live PostgreSQL audit ledger.
            </>
          )}
        </div>
      </div>

      <section className="stg-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <input
            type="search"
            placeholder="Search event, resource ID or action…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              height: 34,
              flex: '1 1 200px',
              padding: '0 10px',
              border: '1px solid #dcdce0',
              borderRadius: 6,
              fontSize: 12,
            }}
          />
          <select
            value={actorFilter}
            onChange={e => setActorFilter(e.target.value)}
            style={{
              height: 34,
              padding: '0 9px',
              border: '1px solid #dcdce0',
              borderRadius: 6,
              background: '#fff',
              fontSize: 12,
            }}
          >
            <option value="">All staff actors</option>
            {initialSettings.staff.map(s => (
              <option key={s.id} value={s.id}>
                {staffFullName(s)}
              </option>
            ))}
          </select>
          <select
            value={catFilter}
            onChange={e => setCatFilter(e.target.value)}
            style={{
              height: 34,
              padding: '0 9px',
              border: '1px solid #dcdce0',
              borderRadius: 6,
              background: '#fff',
              fontSize: 12,
            }}
          >
            <option value="">All categories</option>
            {activityCategories.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={outcomeFilter}
            onChange={e => setOutcomeFilter(e.target.value)}
            style={{
              height: 34,
              padding: '0 9px',
              border: '1px solid #dcdce0',
              borderRadius: 6,
              background: '#fff',
              fontSize: 12,
            }}
          >
            <option value="">All outcomes</option>
            <option value="success">Success</option>
            <option value="denied">Denied</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="an-empty">
            <strong>No administrative activity recorded yet</strong>
            <span>
              Save a setting, create an invitation or update a role to inspect live redacted audit
              records here.
            </span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="catalog-table">
              <thead>
                <tr>
                  <th>Timestamp (UTC)</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Resource</th>
                  <th>Description</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(ev => (
                  <tr
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>
                      {ev.at.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td>
                      <strong>{ev.actorName}</strong>
                      <div style={{ fontSize: 11, color: 'var(--admin-secondary)' }}>
                        {ev.actorRole}
                      </div>
                    </td>
                    <td>
                      <code>{ev.action}</code>
                    </td>
                    <td>{ev.resourceLabel}</td>
                    <td>{ev.description}</td>
                    <td>
                      <span
                        className="stg-badge"
                        data-tone={ev.outcome === 'success' ? 'success' : 'danger'}
                      >
                        {ev.outcome}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Activity Detail Drawer */}
      {selectedEvent && (
        <div
          className="an-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedEvent(null)}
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
                <h2 style={{ fontSize: 16, fontWeight: 720 }}>
                  {selectedEvent.reference} · {selectedEvent.action}
                </h2>
                <p style={{ fontSize: 12, color: 'var(--admin-secondary)', marginTop: 3 }}>
                  {selectedEvent.at}
                </p>
              </div>
              <button
                type="button"
                className="catalog-button"
                onClick={() => setSelectedEvent(null)}
              >
                <X size={14} /> Close
              </button>
            </div>

            <dl className="admin-inventory" style={{ padding: 0 }}>
              <div>
                <dt>Actor</dt>
                <dd>
                  {selectedEvent.actorName} ({selectedEvent.actorRole})
                </dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{selectedEvent.category}</dd>
              </div>
              <div>
                <dt>Resource</dt>
                <dd>
                  {selectedEvent.resourceType} · {selectedEvent.resourceLabel}
                </dd>
              </div>
              <div>
                <dt>Outcome</dt>
                <dd>{selectedEvent.outcome}</dd>
              </div>
              {selectedEvent.reason && (
                <div>
                  <dt>Reason</dt>
                  <dd>{selectedEvent.reason}</dd>
                </div>
              )}
            </dl>

            <p style={{ fontSize: 12.5 }}>{selectedEvent.description}</p>

            {selectedEvent.before && (
              <div style={{ display: 'grid', gap: 4 }}>
                <strong style={{ fontSize: 12 }}>Before snapshot (redacted)</strong>
                <pre
                  style={{
                    margin: 0,
                    padding: 10,
                    borderRadius: 6,
                    background: 'var(--admin-surface)',
                    border: '1px solid var(--admin-line)',
                    fontSize: 11,
                    overflowX: 'auto',
                  }}
                >
                  {JSON.stringify(selectedEvent.before, null, 2)}
                </pre>
              </div>
            )}

            {selectedEvent.after && (
              <div style={{ display: 'grid', gap: 4 }}>
                <strong style={{ fontSize: 12 }}>After snapshot (redacted)</strong>
                <pre
                  style={{
                    margin: 0,
                    padding: 10,
                    borderRadius: 6,
                    background: 'var(--admin-surface)',
                    border: '1px solid var(--admin-line)',
                    fontSize: 11,
                    overflowX: 'auto',
                  }}
                >
                  {JSON.stringify(selectedEvent.after, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE X — /admin/profile/* (Personal Administrative Account)
   ========================================================= */
export function AdminProfileWorkspace({
  initialSettings,
  activeMember,
  section,
  locations,
}: {
  initialSettings: SystemSettingsState;
  activeMember: StaffMember;
  section: 'profile' | 'preferences' | 'security' | 'sessions' | 'notifications';
  locations: readonly InventoryLocation[];
}) {
  const router = useRouter();
  const { settings, pending, feedback, error, setFeedback, setError, mutate } =
    useSettingsMutation(initialSettings);
  const { staff: currentStaff } = usePermissions();
  const member = settings.staff.find(s => s.id === activeMember.id) ?? activeMember;
  const primaryRole = settings.roles.find(r => r.id === member.roleId);
  const effectivePerms = [...resolveStaffPermissions(member, settings.roles)];
  const locMap = new Map(locations.map(l => [l.id, l.name]));

  const [firstName, setFirstName] = useState(member.firstName);
  const [lastName, setLastName] = useState(member.lastName);
  const [phone, setPhone] = useState(member.phone);
  const [jobTitle, setJobTitle] = useState(member.jobTitle);
  const [prefs, setPrefs] = useState(member.preferences);
  const [mutedEvents, setMutedEvents] = useState<string[]>(member.mutedNotificationEvents);

  // Security & Sessions live state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [regenPassword, setRegenPassword] = useState('');
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[] | null>(null);
  const [mfaSetupData, setMfaSetupData] = useState<{
    qrCodeDataUrl: string;
    manualSetupKey: string;
  } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [secBusy, setSecBusy] = useState(false);
  const [mfaEnrolledLive, setMfaEnrolledLive] = useState(member.mfaEnrolled);
  const [remainingCodesCount, setRemainingCodesCount] = useState<number | null>(null);
  const [ownSessions, setOwnSessions] = useState<
    Array<{
      id: string;
      ipAddress: string | null;
      userAgent: string | null;
      createdAt: string;
      lastSeenAt: string;
      idleExpiresAt: string;
      absoluteExpiresAt: string;
      current: boolean;
    }>
  >([]);

  useEffect(() => {
    if (currentStaff.mode !== 'authenticated') return;
    if (section !== 'sessions' && section !== 'security') return;
    let active = true;
    void callStaffApi<{
      mfaEnrolled: boolean;
      remainingRecoveryCodes: number;
      sessions: Array<{
        id: string;
        ipAddress: string | null;
        userAgent: string | null;
        createdAt: string;
        lastSeenAt: string;
        idleExpiresAt: string;
        absoluteExpiresAt: string;
        current: boolean;
      }>;
    }>('/admin/me/sessions').then(res => {
      if (active && res.ok && res.data) {
        setMfaEnrolledLive(res.data.mfaEnrolled);
        setRemainingCodesCount(res.data.remainingRecoveryCodes);
        setOwnSessions(res.data.sessions);
      }
    });
    return () => {
      active = false;
    };
  }, [currentStaff.mode, section]);

  async function savePersonal() {
    await mutate(
      'update-personal-profile',
      {
        firstName,
        lastName,
        phone,
        jobTitle,
        preferences: prefs,
        mutedNotificationEvents: mutedEvents,
      },
      'Saved your personal administrative profile.',
    );
  }

  return (
    <div className="an-workspace">
      <header className="admin-page-heading">
        <div>
          <h1>{staffFullName(member)}</h1>
          <p>
            {primaryRole?.name ?? member.roleId} · {member.email}
          </p>
        </div>
      </header>

      <nav className="an-subnav" aria-label="Personal profile sections">
        {PROFILE_TABS.map(tab => {
          const active =
            (section === 'profile' && tab.href === '/admin/profile') ||
            tab.href.endsWith(`/${section}`);
          return (
            <Link key={tab.href} href={tab.href} data-active={active ? 'true' : undefined}>
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {feedback && <div className="catalog-feedback">{feedback}</div>}
      {error && <div className="catalog-alert">{error}</div>}

      {section === 'profile' && (
        <div className="an-grid-main-side">
          <section className="stg-card">
            <div className="stg-card-head">
              <div>
                <h2>Personal details</h2>
                <p>Profile updates never elevate role or location permissions</p>
              </div>
            </div>
            <div className="stg-grid-2">
              <label className="catalog-field">
                <span>First name</span>
                <input type="text" value={firstName} onChange={e => setFirstName(e.target.value)} />
              </label>
              <label className="catalog-field">
                <span>Last name</span>
                <input type="text" value={lastName} onChange={e => setLastName(e.target.value)} />
              </label>
              <label className="catalog-field">
                <span>Email address (managed by Owner/Admin)</span>
                <input type="email" value={member.email} disabled />
              </label>
              <label className="catalog-field">
                <span>Telephone</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="0712 345 678"
                />
              </label>
              <label className="catalog-field">
                <span>Job title</span>
                <input type="text" value={jobTitle} onChange={e => setJobTitle(e.target.value)} />
              </label>
              <label className="catalog-field">
                <span>Department</span>
                <input type="text" value={member.department} disabled />
              </label>
            </div>
            <div>
              <button
                type="button"
                className="catalog-button catalog-primary"
                disabled={pending}
                onClick={savePersonal}
              >
                Save profile
              </button>
            </div>
          </section>

          <section className="stg-card">
            <div className="stg-card-head">
              <div>
                <h2>Assigned access</h2>
                <p>Read-only effective role & location scope</p>
              </div>
            </div>
            <dl className="admin-inventory" style={{ padding: 0 }}>
              <div>
                <dt>Primary role</dt>
                <dd>{primaryRole?.name}</dd>
              </div>
              <div>
                <dt>Location access</dt>
                <dd>
                  {member.locationAccessMode === 'all'
                    ? 'All locations'
                    : member.assignedLocationIds.map(id => locMap.get(id) ?? id).join(', ')}
                </dd>
              </div>
              <div>
                <dt>Permissions count</dt>
                <dd>{effectivePerms.length}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {section === 'preferences' && (
        <section className="stg-card" style={{ maxWidth: 680 }}>
          <div className="stg-card-head">
            <div>
              <h2>Workspace preferences</h2>
              <p>Customize display density, date formatting and default analytics window</p>
            </div>
          </div>
          <div className="stg-grid-2">
            <label className="catalog-field">
              <span>Preferred interface language</span>
              <select
                value={prefs.language}
                onChange={e => setPrefs({ ...prefs, language: e.target.value as 'en' | 'sw' })}
              >
                <option value="en">English (Complete)</option>
                <option value="sw">Kiswahili (Preference saved · UI translation planned)</option>
              </select>
            </label>
            <label className="catalog-field">
              <span>Date display preference</span>
              <select
                value={prefs.dateFormat}
                onChange={e =>
                  setPrefs({ ...prefs, dateFormat: e.target.value as typeof prefs.dateFormat })
                }
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY (30/11/2026)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (2026-11-30)</option>
                <option value="MMM D, YYYY">MMM D, YYYY (Nov 30, 2026)</option>
              </select>
            </label>
            <label className="catalog-field">
              <span>Default analytics date range</span>
              <select
                value={prefs.defaultAnalyticsPreset}
                onChange={e =>
                  setPrefs({
                    ...prefs,
                    defaultAnalyticsPreset: e.target.value as typeof prefs.defaultAnalyticsPreset,
                  })
                }
              >
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="365d">Last 365 days</option>
              </select>
            </label>
            <label className="catalog-field">
              <span>Table density</span>
              <select
                value={prefs.tableDensity}
                onChange={e =>
                  setPrefs({ ...prefs, tableDensity: e.target.value as 'comfortable' | 'compact' })
                }
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </label>
          </div>
          <div>
            <button
              type="button"
              className="catalog-button catalog-primary"
              disabled={pending}
              onClick={savePersonal}
            >
              Save preferences
            </button>
          </div>
        </section>
      )}

      {section === 'security' && (
        <div className="an-grid-2">
          <section className="stg-card">
            <div className="stg-card-head">
              <div>
                <h2>Password & authentication</h2>
                <p>Argon2id credential rotation & automatic session rotation</p>
              </div>
            </div>
            <dl className="admin-inventory" style={{ padding: 0 }}>
              <div>
                <dt>Required minimum length</dt>
                <dd>{settings.security.passwordMinLength} characters</dd>
              </div>
              <div>
                <dt>Store MFA policy</dt>
                <dd>{settings.security.mfaPolicy}</dd>
              </div>
            </dl>
            {currentStaff.mode === 'authenticated' ? (
              <div style={{ display: 'grid', gap: 10 }}>
                <label className="catalog-field">
                  <span>Current password</span>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                </label>
                <label className="catalog-field">
                  <span>New password (min {settings.security.passwordMinLength} chars)</span>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </label>
                <div>
                  <button
                    type="button"
                    className="catalog-button catalog-primary"
                    disabled={secBusy || !currentPassword || !newPassword}
                    onClick={async () => {
                      setSecBusy(true);
                      setError(null);
                      setFeedback(null);
                      const res = await callStaffApi('/auth/staff/password/change', {
                        method: 'POST',
                        body: { currentPassword, newPassword },
                      });
                      setSecBusy(false);
                      if (res.ok) {
                        setCurrentPassword('');
                        setNewPassword('');
                        setFeedback('Administrative password updated and other sessions revoked.');
                        router.refresh();
                      } else {
                        setError(res.errorMessage || 'Unable to change password.');
                      }
                    }}
                  >
                    Update password
                  </button>
                </div>
              </div>
            ) : (
              <p style={{ fontSize: 12.5, color: 'var(--admin-secondary)' }}>
                Sign in via `/admin/login` to change your Argon2id administrative password.
              </p>
            )}
          </section>

          <section className="stg-card">
            <div className="stg-card-head">
              <div>
                <h2>Multi-factor authentication (MFA)</h2>
                <p>TOTP authenticator & single-use recovery codes</p>
              </div>
              <span className="stg-badge" data-tone={mfaEnrolledLive ? 'success' : 'warning'}>
                {mfaEnrolledLive ? 'Enrolled' : 'Not enrolled'}
              </span>
            </div>
            {currentStaff.mode === 'authenticated' ? (
              <div style={{ display: 'grid', gap: 10 }}>
                {mfaEnrolledLive ? (
                  <>
                    <p style={{ fontSize: 12.5, color: 'var(--admin-secondary)' }}>
                      TOTP 2FA is active on your account. Remaining single-use recovery codes:{' '}
                      <strong>{remainingCodesCount ?? '—'}</strong>.
                    </p>
                    <label className="catalog-field">
                      <span>Confirm current password to regenerate 10 recovery codes</span>
                      <input
                        type="password"
                        value={regenPassword}
                        onChange={e => setRegenPassword(e.target.value)}
                        placeholder="Current password"
                      />
                    </label>
                    <div>
                      <button
                        type="button"
                        className="catalog-button"
                        disabled={secBusy || !regenPassword}
                        onClick={async () => {
                          setSecBusy(true);
                          setError(null);
                          const res = await callStaffApi<{ recoveryCodes: string[] }>(
                            '/admin/security/mfa/recovery-codes/regenerate',
                            { method: 'POST', body: { currentPassword: regenPassword } },
                          );
                          setSecBusy(false);
                          if (res.ok && res.data?.recoveryCodes) {
                            setRegenPassword('');
                            setNewRecoveryCodes(res.data.recoveryCodes);
                            setRemainingCodesCount(res.data.recoveryCodes.length);
                            setFeedback(
                              'Generated 10 fresh recovery codes (previous codes invalidated).',
                            );
                          } else {
                            setError(res.errorMessage || 'Unable to regenerate recovery codes.');
                          }
                        }}
                      >
                        Regenerate recovery codes
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {!mfaSetupData ? (
                      <div>
                        <button
                          type="button"
                          className="catalog-button catalog-primary"
                          disabled={secBusy}
                          onClick={async () => {
                            setSecBusy(true);
                            const res = await callStaffApi<{
                              qrCodeDataUrl: string;
                              manualSetupKey: string;
                            }>('/auth/staff/mfa/enroll', { method: 'POST', body: {} });
                            setSecBusy(false);
                            if (res.ok && res.data) {
                              setMfaSetupData(res.data);
                            } else {
                              setError(res.errorMessage || 'Unable to start MFA enrollment.');
                            }
                          }}
                        >
                          Set up authenticator app
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 10 }}>
                        <img
                          src={mfaSetupData.qrCodeDataUrl}
                          alt="TOTP QR code"
                          style={{
                            width: 164,
                            height: 164,
                            border: '1px solid var(--admin-line)',
                            borderRadius: 6,
                          }}
                        />
                        <div style={{ fontSize: 11.5 }}>
                          Manual setup key:{' '}
                          <code data-testid="mfa-manual-secret">{mfaSetupData.manualSetupKey}</code>
                        </div>
                        <label className="catalog-field">
                          <span>6-digit authenticator code</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={mfaVerifyCode}
                            onChange={e => setMfaVerifyCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="123456"
                          />
                        </label>
                        <div>
                          <button
                            type="button"
                            className="catalog-button catalog-primary"
                            disabled={secBusy || mfaVerifyCode.length !== 6}
                            onClick={async () => {
                              setSecBusy(true);
                              const res = await callStaffApi<{ recoveryCodes: string[] }>(
                                '/auth/staff/mfa/enroll/confirm',
                                { method: 'POST', body: { code: mfaVerifyCode } },
                              );
                              setSecBusy(false);
                              if (res.ok && res.data) {
                                setMfaEnrolledLive(true);
                                setMfaSetupData(null);
                                setMfaVerifyCode('');
                                setNewRecoveryCodes(res.data.recoveryCodes);
                                setRemainingCodesCount(res.data.recoveryCodes.length);
                                setFeedback('TOTP MFA enabled on your account.');
                                router.refresh();
                              } else {
                                setError(res.errorMessage || 'Invalid TOTP code.');
                              }
                            }}
                          >
                            Confirm MFA enrollment
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {newRecoveryCodes && (
                  <div
                    data-testid="recovery-codes-panel"
                    style={{
                      padding: 12,
                      borderRadius: 6,
                      background: 'var(--admin-surface)',
                      border: '1px solid var(--admin-line)',
                      display: 'grid',
                      gap: 6,
                    }}
                  >
                    <strong style={{ fontSize: 12 }}>
                      Save these 10 single-use recovery codes now:
                    </strong>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 4,
                        fontFamily: 'monospace',
                        fontSize: 12,
                      }}
                    >
                      {newRecoveryCodes.map(c => (
                        <code key={c}>{c}</code>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ fontSize: 12.5, color: 'var(--admin-secondary)' }}>
                Sign in via `/admin/login` to enroll TOTP MFA or regenerate recovery codes.
              </p>
            )}
          </section>
        </div>
      )}

      {section === 'sessions' && (
        <section className="stg-card" style={{ maxWidth: 740 }}>
          <div className="stg-card-head">
            <div>
              <h2>Active administrative sessions</h2>
              <p>
                Idle timeout: {settings.security.idleTimeoutMinutes} min · Absolute lifetime:{' '}
                {settings.security.sessionDurationHours}h
              </p>
            </div>
            {currentStaff.mode === 'authenticated' && ownSessions.length > 0 && (
              <button
                type="button"
                className="catalog-button catalog-text-danger"
                disabled={secBusy}
                onClick={async () => {
                  setSecBusy(true);
                  setAdminLoggedOutMarker();
                  await callStaffApi('/auth/staff/logout-all', { method: 'POST' });
                  router.replace('/admin/login');
                  router.refresh();
                }}
              >
                Sign out all devices
              </button>
            )}
          </div>
          {currentStaff.mode === 'authenticated' ? (
            <div style={{ display: 'grid', gap: 8 }}>
              {ownSessions.map(sess => (
                <div key={sess.id} className="stg-toggle-row">
                  <div>
                    <strong>
                      {sess.current ? 'Current session' : sess.ipAddress || 'Administrative device'}
                    </strong>
                    <p>
                      {sess.userAgent ? `${sess.userAgent.slice(0, 72)} · ` : ''}
                      Last active {sess.lastSeenAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {sess.current && (
                      <span className="stg-badge" data-tone="success">
                        Current
                      </span>
                    )}
                    <button
                      type="button"
                      className="catalog-button catalog-text-danger"
                      style={{ minHeight: 28, fontSize: 11.5 }}
                      disabled={secBusy}
                      onClick={async () => {
                        setSecBusy(true);
                        const res = await callStaffApi(`/admin/me/sessions/${sess.id}`, {
                          method: 'DELETE',
                        });
                        setSecBusy(false);
                        if (res.ok) {
                          if (sess.current) {
                            setAdminLoggedOutMarker();
                            router.replace('/admin/login');
                            router.refresh();
                          } else {
                            setOwnSessions(prev => prev.filter(s => s.id !== sess.id));
                            setFeedback('Session revoked.');
                          }
                        } else {
                          setError(res.errorMessage || 'Unable to revoke session.');
                        }
                      }}
                    >
                      {sess.current ? 'Sign out' : 'Revoke'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="stg-toggle-row">
              <div>
                <strong>Local Development Preview Session (Current)</strong>
                <p>Active role preview: {primaryRole?.name}</p>
              </div>
              <span className="stg-badge" data-tone="success">
                Current preview
              </span>
            </div>
          )}
        </section>
      )}

      {section === 'notifications' && (
        <section className="stg-card" style={{ maxWidth: 760 }}>
          <div className="stg-card-head">
            <div>
              <h2>Personal in-app alert subscriptions</h2>
              <p>Mute or enable operational bell notifications for your account</p>
            </div>
          </div>
          <div>
            {settings.notificationPreferences.map(np => {
              const subscribed = !mutedEvents.includes(np.eventKey);
              return (
                <div key={np.eventKey} className="stg-toggle-row">
                  <div>
                    <strong>{np.label}</strong>
                    <p>
                      Category: {np.category} · Store-wide in-app enabled:{' '}
                      {np.inApp ? 'Yes' : 'Paused globally'}
                    </p>
                  </div>
                  <label className="catalog-check">
                    <input
                      type="checkbox"
                      checked={subscribed}
                      onChange={() =>
                        setMutedEvents(prev =>
                          subscribed ? [...prev, np.eventKey] : prev.filter(k => k !== np.eventKey),
                        )
                      }
                    />
                    Receive alert
                  </label>
                </div>
              );
            })}
          </div>
          <div>
            <button
              type="button"
              className="catalog-button catalog-primary"
              disabled={pending}
              onClick={savePersonal}
            >
              Save notification subscriptions
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
