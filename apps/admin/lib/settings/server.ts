import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isAdminPreviewEnabled } from '@jerseytz/config';
import type { PreviewAccess } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localCustomersRepository } from '../customers/repository';
import { localDeliveryRepository } from '../delivery/repository';
import { localDiscountsRepository } from '../discounts/repository';
import { DEFAULT_LOCATION_ID, type InventoryState } from '../inventory/model';
import { localInventoryRepository } from '../inventory/repository';
import { localMarketingRepository } from '../marketing/repository';
import { localOrdersRepository } from '../orders/repository';
import { localPaymentsRepository } from '../payments/repository';
import { localStorefrontRepository } from '../storefront/repository';
import {
  type ActivityCategory,
  type AdministrativeActivity,
  initialSystemSettingsState,
  resolveStaffPermissions,
  type StaffInvitation,
  type StaffMember,
  staffFullName,
  type SystemSettingsState,
} from './model';
import { buildOperationalNotifications, type AdminNotificationItem } from './notifications';
import type { AuditActor } from './operations';
import type { GranularPermission, RoleRecord } from './permissions';
import { localSettingsRepository } from './repository';

export const DEV_ROLE_PREVIEW_COOKIE = 'jerseytz_dev_staff_id';

export type ResolvedStaffSessionContext = {
  access: PreviewAccess;
  actor: AuditActor;
  member: StaffMember;
  primaryRole: RoleRecord;
  permissionsSet: Set<GranularPermission>;
  settings: SystemSettingsState;
  allPreviewStaff: { id: string; name: string; roleName: string; status: string }[];
};

function resolveUpstreamApiBase(): string {
  return (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/+$/, '');
}

async function fetchBackendJson<T>(path: string, cookieHeader: string): Promise<T | null> {
  try {
    const res = await fetch(`${resolveUpstreamApiBase()}/api/v1${path}`, {
      headers: { Accept: 'application/json', Cookie: cookieHeader },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function readBackendStaffAuthStage(): Promise<
  | { stage: 'unauthenticated' }
  | {
      stage: 'mfa_enroll' | 'mfa_challenge';
      preauthStaff: { id: string; fullName: string; email: string; mfaEnrolled: boolean };
      csrfToken: string;
    }
  | {
      stage: 'full';
      cookieHeader: string;
      staff: {
        id: string;
        firstName: string;
        lastName: string;
        fullName: string;
        email: string;
        phone: string | null;
        jobTitle: string;
        department: string;
        status: string;
        isOwner: boolean;
        mfaEnrolled: boolean;
        primaryRoleId: string;
        primaryRoleName: string;
        additionalRoleIds: string[];
        permissions: GranularPermission[];
        locationScopeMode: 'all' | 'selected' | 'none';
        assignedLocationCodes: string[];
        primaryLocationCode: string;
      };
      securityPolicy: SystemSettingsState['security'];
    }
> {
  const cookieStore = await cookies();
  const hasSessionCookie = Boolean(cookieStore.get('jtz_staff_sid')?.value);
  const hasPreauthCookie = Boolean(cookieStore.get('jtz_staff_preauth')?.value);
  if (!hasSessionCookie && !hasPreauthCookie) {
    return { stage: 'unauthenticated' };
  }

  const cookieHeader = cookieStore
    .getAll()
    .map(c => `${c.name}=${encodeURIComponent(c.value)}`)
    .join('; ');

  const me = await fetchBackendJson<{
    authenticated: boolean;
    stage: 'full' | 'mfa_enroll' | 'mfa_challenge';
    staff?: {
      id: string;
      firstName: string;
      lastName: string;
      fullName: string;
      email: string;
      phone: string | null;
      jobTitle: string;
      department: string;
      status: string;
      isOwner: boolean;
      mfaEnrolled: boolean;
      primaryRoleId: string;
      primaryRoleName: string;
      additionalRoleIds: string[];
      permissions: GranularPermission[];
      locationScopeMode: 'all' | 'selected' | 'none';
      assignedLocationCodes: string[];
      primaryLocationCode: string;
    };
    preauthStaff?: { id: string; fullName: string; email: string; mfaEnrolled: boolean };
    csrfToken: string;
    securityPolicy?: SystemSettingsState['security'];
  }>('/auth/staff/me', cookieHeader);

  if (!me) {
    return { stage: 'unauthenticated' };
  }

  if (me.stage === 'mfa_enroll' || me.stage === 'mfa_challenge') {
    return {
      stage: me.stage,
      preauthStaff: me.preauthStaff!,
      csrfToken: me.csrfToken,
    };
  }

  if (me.authenticated && me.staff) {
    return {
      stage: 'full',
      cookieHeader,
      staff: me.staff,
      securityPolicy: me.securityPolicy ?? initialSystemSettingsState().security,
    };
  }

  return { stage: 'unauthenticated' };
}

/**
 * Resolves the active administrative staff session:
 * 1. If `jtz_staff_preauth` is active -> redirects to `/admin/mfa` (incomplete MFA never accesses `/admin`).
 * 2. If `jtz_staff_sid` is active -> hydrates real staff, roles, invitations, security policy, and audit events
 *    from PostgreSQL via `@jerseytz/api` (`mode: 'authenticated'`).
 * 3. Otherwise -> redirects to `/admin/login`, EXCEPT in explicit local unmigrated-module preview mode
 *    (`NODE_ENV === 'development' && JERSEYTZ_ADMIN_PREVIEW === '1'` without `jtz_admin_logged_out=1`).
 */
export const resolveActiveStaffContext = cache(async (): Promise<ResolvedStaffSessionContext> => {
  const authState = await readBackendStaffAuthStage();

  if (authState.stage === 'mfa_enroll' || authState.stage === 'mfa_challenge') {
    redirect('/admin/mfa');
  }

  if (authState.stage === 'full') {
    const me = authState.staff;
    const permissionsSet = new Set<GranularPermission>(me.permissions);

    // Hydrate authorized identity datasets from PostgreSQL (never fallback to fake staff/invitations!)
    const [rolesRes, staffRes, invitesRes, auditRes] = await Promise.all([
      permissionsSet.has('roles.read') || permissionsSet.has('staff.read')
        ? fetchBackendJson<
            Array<{
              id: string;
              slug: string;
              name: string;
              description: string;
              type: RoleRecord['type'];
              protected: boolean;
              archived: boolean;
              locationScope: 'all' | 'selected' | 'none';
              permissions: GranularPermission[];
              updatedAt: string;
            }>
          >('/admin/roles', authState.cookieHeader)
        : Promise.resolve(null),
      permissionsSet.has('staff.read')
        ? fetchBackendJson<{
            items: Array<{
              id: string;
              firstName: string;
              lastName: string;
              email: string;
              normalizedEmail: string;
              phone: string;
              jobTitle: string;
              department: string;
              roleId: string;
              additionalRoleIds: string[];
              locationAccessMode: 'all' | 'selected';
              assignedLocationIds: string[];
              primaryLocationId: string;
              status: StaffMember['status'];
              mfaEnrolled: boolean;
              preferences: StaffMember['preferences'];
              mutedNotificationEvents: string[];
              createdAt: string;
              updatedAt: string;
              lastActiveAt: string | null;
            }>;
          }>('/admin/staff?limit=100', authState.cookieHeader)
        : Promise.resolve(null),
      permissionsSet.has('staff.read')
        ? fetchBackendJson<{
            items: Array<{
              id: string;
              reference: string;
              firstName: string;
              lastName: string;
              email: string;
              normalizedEmail: string;
              phone: string;
              jobTitle: string;
              department: string;
              roleId: string;
              locationAccessMode: 'all' | 'selected';
              assignedLocationIds: string[];
              primaryLocationId: string;
              message: string;
              status: StaffInvitation['status'];
              deliveryStatus: string;
              createdAt: string;
              expiresAt: string;
              updatedAt: string;
              invitedByStaffId: string | null;
              invitedByName: string;
            }>;
          }>('/admin/staff/invitations', authState.cookieHeader)
        : Promise.resolve(null),
      permissionsSet.has('audit_logs.read')
        ? fetchBackendJson<{
            items: Array<{
              id: string;
              reference: string;
              eventType: string;
              category: string;
              actorStaffId: string | null;
              actorLabel: string;
              actorRoleLabel: string;
              targetType: string;
              targetId: string;
              targetLabel: string;
              description: string;
              outcome: 'success' | 'denied' | 'failed';
              reason: string;
              metadata: Record<string, unknown> | null;
              createdAt: string;
            }>;
          }>('/admin/security/audit-events?limit=100', authState.cookieHeader)
        : Promise.resolve(null),
    ]);

    const baseSettings = isAdminPreviewEnabled()
      ? await localSettingsRepository(catalogueDirectory(process.cwd())).read()
      : initialSystemSettingsState();

    const mappedRoles: RoleRecord[] = rolesRes
      ? rolesRes.map(r => ({
          id: r.id,
          slug: r.slug,
          name: r.name,
          description: r.description,
          type: r.type,
          protected: r.protected,
          archived: r.archived,
          locationScope: r.locationScope === 'all' ? 'all' : 'selected',
          permissions: r.permissions,
          updatedAt: r.updatedAt,
        }))
      : baseSettings.roles;

    const selfMember: StaffMember = {
      id: me.id,
      firstName: me.firstName,
      lastName: me.lastName,
      email: me.email,
      normalizedEmail: me.email.toLowerCase(),
      phone: me.phone ?? '',
      avatarKey: '',
      jobTitle: me.jobTitle,
      department: me.department,
      roleId: me.primaryRoleId,
      additionalRoleIds: me.additionalRoleIds,
      locationAccessMode: me.locationScopeMode === 'all' ? 'all' : 'selected',
      assignedLocationIds: me.assignedLocationCodes,
      primaryLocationId: me.primaryLocationCode || DEFAULT_LOCATION_ID,
      status: 'active',
      mfaEnrolled: me.mfaEnrolled,
      preferences: {
        language: 'en',
        timezone: 'Africa/Dar_es_Salaam',
        dateFormat: 'DD/MM/YYYY',
        defaultAnalyticsPreset: '30d',
        tableDensity: 'comfortable',
      },
      mutedNotificationEvents: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };

    const mappedStaff: StaffMember[] = staffRes
      ? staffRes.items.map(s => ({
          id: s.id,
          firstName: s.firstName,
          lastName: s.lastName,
          email: s.email,
          normalizedEmail: s.normalizedEmail,
          phone: s.phone,
          avatarKey: '',
          jobTitle: s.jobTitle,
          department: s.department,
          roleId: s.roleId,
          additionalRoleIds: s.additionalRoleIds,
          locationAccessMode: s.locationAccessMode,
          assignedLocationIds: s.assignedLocationIds,
          primaryLocationId: s.primaryLocationId,
          status: s.status,
          mfaEnrolled: s.mfaEnrolled,
          preferences:
            s.preferences && typeof s.preferences === 'object'
              ? {
                  ...selfMember.preferences,
                  ...(s.preferences as Partial<StaffMember['preferences']>),
                }
              : selfMember.preferences,
          mutedNotificationEvents: s.mutedNotificationEvents ?? [],
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          lastActiveAt: s.lastActiveAt,
        }))
      : [selfMember];

    const activeMember = mappedStaff.find(s => s.id === me.id) ?? selfMember;

    const mappedInvitations: StaffInvitation[] = invitesRes
      ? invitesRes.items.map(inv => ({
          id: inv.id,
          reference: inv.reference,
          firstName: inv.firstName,
          lastName: inv.lastName,
          email: inv.email,
          normalizedEmail: inv.normalizedEmail,
          phone: inv.phone,
          jobTitle: inv.jobTitle,
          department: inv.department,
          roleId: inv.roleId,
          locationAccessMode: inv.locationAccessMode,
          assignedLocationIds: inv.assignedLocationIds,
          primaryLocationId: inv.primaryLocationId,
          message: inv.message,
          status: inv.status,
          isDevelopmentPreview: false,
          emailDeliveryStatus:
            inv.deliveryStatus === 'sent_smtp' ? 'preview-not-sent' : 'provider-unconfigured',
          createdAt: inv.createdAt,
          expiresAt: inv.expiresAt,
          updatedAt: inv.updatedAt,
          invitedByStaffId: inv.invitedByStaffId ?? '',
          invitedByName: inv.invitedByName,
        }))
      : [];

    const mappedActivities: AdministrativeActivity[] = auditRes
      ? auditRes.items.map(ev => ({
          id: ev.id,
          reference: ev.reference,
          at: ev.createdAt,
          actorId: ev.actorStaffId ?? '',
          actorName: ev.actorLabel,
          actorRole: ev.actorRoleLabel || 'Staff',
          category: (['staff', 'security', 'settings'].includes(ev.category)
            ? ev.category
            : 'security') as ActivityCategory,
          action: ev.eventType,
          resourceType: ev.targetType,
          resourceId: ev.targetId,
          resourceLabel: ev.targetLabel || ev.targetType,
          description: ev.description,
          outcome: ev.outcome,
          reason: ev.reason,
          before: null,
          after: ev.metadata,
        }))
      : [];

    const hydratedSettings: SystemSettingsState = {
      ...baseSettings,
      roles: mappedRoles,
      staff: mappedStaff,
      invitations: mappedInvitations,
      activities: mappedActivities,
      security: authState.securityPolicy,
    };

    const primaryRole =
      mappedRoles.find(r => r.id === me.primaryRoleId) ??
      ({
        id: me.primaryRoleId,
        slug: me.primaryRoleId,
        name: me.primaryRoleName,
        description: '',
        type: me.isOwner ? 'system-owner' : 'custom',
        protected: me.isOwner,
        archived: false,
        locationScope: me.locationScopeMode === 'all' ? 'all' : 'selected',
        permissions: me.permissions,
        updatedAt: new Date().toISOString(),
      } satisfies RoleRecord);

    const access: PreviewAccess = {
      mode: 'authenticated',
      staffId: me.id,
      name: me.fullName,
      email: me.email,
      roleId: me.primaryRoleId,
      roleLabel: me.primaryRoleName,
      isOwner: me.isOwner,
      mfaEnrolled: me.mfaEnrolled,
      permissions: me.permissions,
      locationAccessMode: me.locationScopeMode === 'all' ? 'all' : 'selected',
      assignedLocationIds: me.assignedLocationCodes,
      primaryLocationId: me.primaryLocationCode || DEFAULT_LOCATION_ID,
    };

    const actor: AuditActor = {
      id: me.id,
      name: me.fullName,
      roleLabel: me.primaryRoleName,
      isOwner: me.isOwner,
    };

    return {
      access,
      actor,
      member: activeMember,
      primaryRole,
      permissionsSet,
      settings: hydratedSettings,
      allPreviewStaff: [],
    };
  }

  // No authenticated session: check if explicit logout marker is set or preview is disabled
  const cookieStore = await cookies();
  const explicitlyLoggedOut = cookieStore.get('jtz_admin_logged_out')?.value === '1';

  if (!isAdminPreviewEnabled() || explicitlyLoggedOut) {
    redirect('/admin/login');
  }

  // Transitional local development preview for unmigrated business modules
  const dir = catalogueDirectory(process.cwd());
  const settings = await localSettingsRepository(dir).read();
  const requestedStaffId = cookieStore.get(DEV_ROLE_PREVIEW_COOKIE)?.value?.trim() ?? '';

  const activeCandidates = settings.staff.filter(s => s.status === 'active');
  const member =
    activeCandidates.find(s => s.id === requestedStaffId) ??
    activeCandidates.find(s => s.roleId === 'role-owner') ??
    activeCandidates[0] ??
    settings.staff[0];

  const primaryRole = settings.roles.find(r => r.id === member.roleId) ?? settings.roles[0];
  const permissionsSet = resolveStaffPermissions(member, settings.roles);
  const isOwner = member.roleId === 'role-owner' || member.additionalRoleIds.includes('role-owner');

  const access: PreviewAccess = {
    mode: 'preview',
    staffId: member.id,
    name: staffFullName(member),
    email: member.email,
    roleId: primaryRole.id,
    roleLabel: `${primaryRole.name} (Preview)`,
    isOwner,
    permissions: [...permissionsSet],
    locationAccessMode: member.locationAccessMode,
    assignedLocationIds: member.assignedLocationIds,
    primaryLocationId: member.primaryLocationId,
  };

  const actor: AuditActor = {
    id: member.id,
    name: staffFullName(member),
    roleLabel: primaryRole.name,
    isOwner,
  };

  const roleMap = new Map(settings.roles.map(r => [r.id, r.name]));
  const allPreviewStaff = activeCandidates.map(s => ({
    id: s.id,
    name: staffFullName(s),
    roleName: roleMap.get(s.roleId) ?? s.roleId,
    status: s.status,
  }));

  return { access, actor, member, primaryRole, permissionsSet, settings, allPreviewStaff };
});

export const readAdminShellContext = cache(
  async (): Promise<{
    staffContext: ResolvedStaffSessionContext;
    notifications: AdminNotificationItem[];
    storeDisplayName: string;
    adminBrandSubtitle: string;
  }> => {
    const staffContext = await resolveActiveStaffContext();
    if (!isAdminPreviewEnabled()) {
      return {
        staffContext,
        notifications: [],
        storeDisplayName: staffContext.settings.general.storeDisplayName,
        adminBrandSubtitle: staffContext.settings.general.adminBrandSubtitle,
      };
    }

    const dir = catalogueDirectory(process.cwd());
    const catalogue = await localRepository(dir).read();
    const [inventory, orders, customers, payments, delivery, marketing, storefront] =
      await Promise.all([
        localInventoryRepository(dir).read(catalogue),
        localOrdersRepository(dir).read(),
        localCustomersRepository(dir).read(),
        localPaymentsRepository(dir).read(),
        localDeliveryRepository(dir).read(),
        localMarketingRepository(dir).read(),
        localStorefrontRepository(dir).read(),
      ]);

    const notifications = buildOperationalNotifications({
      catalogue,
      inventory,
      orders,
      customers,
      payments,
      delivery,
      marketing,
      storefront,
      settings: staffContext.settings,
      activeStaff: staffContext.member,
    });

    return {
      staffContext,
      notifications,
      storeDisplayName: staffContext.settings.general.storeDisplayName,
      adminBrandSubtitle: staffContext.settings.general.adminBrandSubtitle,
    };
  },
);

export const readFullSettingsBundle = cache(async () => {
  const staffContext = await resolveActiveStaffContext();

  if (!isAdminPreviewEnabled()) {
    const fallbackLocations: InventoryState = {
      revision: 0,
      sequence: 0,
      locations: [
        {
          id: 'dev-main',
          code: 'DSM-MAIN',
          name: 'Dar es Salaam Main Warehouse',
          type: 'warehouse',
          region: 'Dar es Salaam',
          district: 'Kinondoni',
          street: 'Mikocheni Industrial Area',
          contact: '+255 700 000 000',
          active: true,
          isDefault: true,
          notes: '',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: null,
        },
        {
          id: 'arusha-branch',
          code: 'ARS-RETAIL',
          name: 'Arusha Flagship Store',
          type: 'retail',
          region: 'Arusha',
          district: 'Arusha Urban',
          street: 'Clock Tower Road',
          contact: '+255 700 000 001',
          active: true,
          isDefault: false,
          notes: '',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: null,
        },
      ],
      balances: [],
      configs: [],
      movements: [],
      counts: [],
      processedKeys: [],
      settings: {
        defaultTracking: true,
        defaultLowStockThreshold: 5,
        defaultReorderQuantity: 20,
        defaultLocationId: 'dev-main',
        outOfStockBehavior: 'show-disabled',
        unverifiedBehavior: 'require-initialization',
        showIncoming: false,
        showUnavailable: true,
      },
    };
    return {
      staffContext,
      settings: staffContext.settings,
      inventory: fallbackLocations,
      notifications: [] as AdminNotificationItem[],
    };
  }

  const dir = catalogueDirectory(process.cwd());
  const catalogue = await localRepository(dir).read();
  const [inventory, orders, customers, payments, delivery, discounts, marketing, storefront] =
    await Promise.all([
      localInventoryRepository(dir).read(catalogue),
      localOrdersRepository(dir).read(),
      localCustomersRepository(dir).read(),
      localPaymentsRepository(dir).read(),
      localDeliveryRepository(dir).read(),
      localDiscountsRepository(dir).read(),
      localMarketingRepository(dir).read(),
      localStorefrontRepository(dir).read(),
    ]);

  const notifications = buildOperationalNotifications({
    catalogue,
    inventory,
    orders,
    customers,
    payments,
    delivery,
    marketing,
    storefront,
    settings: staffContext.settings,
    activeStaff: staffContext.member,
  });

  return {
    staffContext,
    settings: staffContext.settings,
    catalogue,
    inventory,
    orders,
    customers,
    payments,
    delivery,
    discounts,
    marketing,
    storefront,
    notifications,
  };
});
