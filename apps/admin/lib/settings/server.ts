import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { assertDevelopmentPreviewEnabled, type PreviewAccess } from '../access';
import { catalogueDirectory, localRepository } from '../catalogue/repository';
import { localCustomersRepository } from '../customers/repository';
import { localDeliveryRepository } from '../delivery/repository';
import { localDiscountsRepository } from '../discounts/repository';
import { localInventoryRepository } from '../inventory/repository';
import { localMarketingRepository } from '../marketing/repository';
import { localOrdersRepository } from '../orders/repository';
import { localPaymentsRepository } from '../payments/repository';
import { localStorefrontRepository } from '../storefront/repository';
import { resolveStaffPermissions, staffFullName, type StaffMember, type SystemSettingsState } from './model';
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

/**
 * Resolves the active development staff identity and effective granular permissions.
 * Fails closed (`notFound()`) in production or when JERSEYTZ_ADMIN_PREVIEW !== '1'.
 */
export const resolveActiveStaffContext = cache(async (): Promise<ResolvedStaffSessionContext> => {
  assertDevelopmentPreviewEnabled();
  const dir = catalogueDirectory(process.cwd());
  const settings = await localSettingsRepository(dir).read();
  const cookieStore = await cookies();
  const requestedStaffId = cookieStore.get(DEV_ROLE_PREVIEW_COOKIE)?.value?.trim() ?? '';

  const activeCandidates = settings.staff.filter(s => s.status === 'active');
  const member = activeCandidates.find(s => s.id === requestedStaffId)
    ?? activeCandidates.find(s => s.roleId === 'role-owner')
    ?? activeCandidates[0]
    ?? settings.staff[0];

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

export const readAdminShellContext = cache(async (): Promise<{
  staffContext: ResolvedStaffSessionContext;
  notifications: AdminNotificationItem[];
  storeDisplayName: string;
  adminBrandSubtitle: string;
}> => {
  const staffContext = await resolveActiveStaffContext();
  const dir = catalogueDirectory(process.cwd());
  const catalogue = await localRepository(dir).read();
  const [inventory, orders, customers, payments, delivery, marketing, storefront] = await Promise.all([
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
});

export const readFullSettingsBundle = cache(async () => {
  const staffContext = await resolveActiveStaffContext();
  const dir = catalogueDirectory(process.cwd());
  const catalogue = await localRepository(dir).read();
  const [inventory, orders, customers, payments, delivery, discounts, marketing, storefront] = await Promise.all([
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
