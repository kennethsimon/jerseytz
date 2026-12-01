import { randomUUID } from 'node:crypto';
import { slugify } from '../catalogue/model.ts';
import { sanitizeSpreadsheetCell, serializeFormulaSafeCsv } from '../analytics/reports.ts';
import {
  effectiveInvitationStatus,
  redactSensitiveValues,
  resolveStaffPermissions,
  staffFullName,
  type ActivityCategory,
  type AdministrativeActivity,
  type CheckoutModuleSettings,
  type CustomerModuleSettings,
  type DataRetentionSettings,
  type FeatureFlagsConfiguration,
  type GeneralStoreSettings,
  type IntegrationConnectionStatus,
  type LocalizationSettings,
  type LocationExtendedCapability,
  type MaintenanceConfiguration,
  type NotificationEventPreference,
  type OrderModuleSettings,
  type PersonalizationModuleSettings,
  type PrivateBusinessInformation,
  type SecurityPolicySettings,
  type StaffInvitation,
  type StaffMember,
  type StaffPersonalPreferences,
  type StaffStatus,
  type SystemSettingsState,
  type TaxRule,
  type TaxSettings,
} from './model.ts';
import {
  findMissingPermissionDependencies,
  normalizePermissionsWithDependencies,
  PERMISSION_IDS,
  PERMISSION_REGISTRY,
  type GranularPermission,
  type LocationAccessMode,
  type RoleRecord,
} from './permissions.ts';

export class SettingsError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type AuditActor = {
  id: string;
  name: string;
  roleLabel: string;
  isOwner: boolean;
};

export const DEFAULT_OWNER_ACTOR: AuditActor = {
  id: 'staff-owner',
  name: 'Amina Mwakasege',
  roleLabel: 'Store Owner',
  isOwner: true,
};

function nextRef(state: SystemSettingsState, prefix: string): string {
  state.sequence += 1;
  return `${prefix}-${state.sequence}`;
}

export function appendActivityEvent(
  state: SystemSettingsState,
  actor: AuditActor,
  entry: {
    category: ActivityCategory;
    action: string;
    resourceType: string;
    resourceId: string;
    resourceLabel: string;
    description: string;
    outcome?: 'success' | 'denied' | 'failed';
    reason?: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    nowIso?: string;
  },
): AdministrativeActivity {
  const act: AdministrativeActivity = {
    id: randomUUID(),
    reference: nextRef(state, 'ACT'),
    at: entry.nowIso ?? new Date().toISOString(),
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.roleLabel,
    category: entry.category,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    resourceLabel: entry.resourceLabel,
    description: entry.description,
    outcome: entry.outcome ?? 'success',
    reason: (entry.reason ?? '').trim().slice(0, 300),
    before: entry.before ? (redactSensitiveValues(entry.before) as Record<string, unknown>) : null,
    after: entry.after ? (redactSensitiveValues(entry.after) as Record<string, unknown>) : null,
  };
  state.activities.unshift(act);
  if (state.activities.length > 500) state.activities.length = 500;
  return act;
}

export function countActiveOwners(state: SystemSettingsState): number {
  return state.staff.filter(
    s =>
      s.status === 'active' &&
      (s.roleId === 'role-owner' || s.additionalRoleIds.includes('role-owner')),
  ).length;
}

function validateEmail(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new SettingsError('Enter a valid email address.');
  }
  return clean;
}

function validateValidLocations(
  locationIds: readonly string[],
  validLocationIds?: readonly string[],
) {
  if (!validLocationIds || validLocationIds.length === 0) return;
  const set = new Set(validLocationIds);
  for (const id of locationIds) {
    if (!set.has(id)) throw new SettingsError(`Unknown store or warehouse location "${id}".`);
  }
}

/* =========================================================
   ROLE MANAGEMENT
   ========================================================= */
export function saveRole(
  current: SystemSettingsState,
  actor: AuditActor,
  input: {
    id?: string;
    name: string;
    description?: string;
    locationScope?: LocationAccessMode;
    permissions?: GranularPermission[];
    strictDependencies?: boolean;
  },
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; role: RoleRecord } {
  const name = (input.name ?? '').trim().slice(0, 80);
  if (!name) throw new SettingsError('Enter a role name.');

  const state = structuredClone(current);
  const existingIdx = input.id ? state.roles.findIndex(r => r.id === input.id) : -1;
  const existing = existingIdx >= 0 ? state.roles[existingIdx] : undefined;

  if (existing?.type === 'system-owner') {
    throw new SettingsError(
      'The Store Owner system role is protected and cannot be modified.',
      403,
    );
  }
  if (existing?.protected && !actor.isOwner) {
    throw new SettingsError(
      'Only a Store Owner may modify protected administrative role templates.',
      403,
    );
  }

  const duplicate = state.roles.find(
    r => r.id !== existing?.id && r.name.toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    throw new SettingsError(`A role named "${name}" already exists.`);
  }

  // Default to least privilege: empty array when creating a new custom role without explicit grants!
  const rawPerms = (input.permissions ?? []).filter((p): p is GranularPermission =>
    Boolean(PERMISSION_REGISTRY[p]),
  );

  if (input.strictDependencies) {
    const missing = findMissingPermissionDependencies(rawPerms);
    if (missing.length > 0) {
      const first = missing[0];
      throw new SettingsError(
        `Permission "${first.permission}" requires "${first.missing}" (${PERMISSION_REGISTRY[first.missing].label}).`,
      );
    }
  }

  // Non-owners cannot grant permissions they do not hold themselves
  if (!actor.isOwner) {
    const actorStaff = state.staff.find(s => s.id === actor.id);
    const actorPerms = resolveStaffPermissions(actorStaff, state.roles);
    for (const p of rawPerms) {
      if (!actorPerms.has(p)) {
        throw new SettingsError(
          `Cannot grant permission "${p}" because your own role does not hold it.`,
          403,
        );
      }
    }
  }

  const normalizedPerms = normalizePermissionsWithDependencies(rawPerms);
  const role: RoleRecord = {
    id: existing?.id ?? `role-${slugify(name).slice(0, 32)}-${randomUUID().slice(0, 4)}`,
    name,
    slug: existing?.slug ?? slugify(name),
    description: (input.description ?? existing?.description ?? '').trim().slice(0, 300),
    type: existing?.type ?? 'custom',
    protected: existing?.protected ?? false,
    archived: existing?.archived ?? false,
    locationScope: input.locationScope === 'selected' ? 'selected' : 'all',
    permissions: normalizedPerms,
    updatedAt: nowIso,
  };

  if (existingIdx >= 0) state.roles[existingIdx] = role;
  else state.roles.push(role);
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'staff',
    action: existing ? 'role.updated' : 'role.created',
    resourceType: 'role',
    resourceId: role.id,
    resourceLabel: role.name,
    description: existing
      ? `Updated role "${role.name}" (${role.permissions.length} permissions).`
      : `Created custom role "${role.name}" (${role.permissions.length} permissions).`,
    before: existing
      ? { name: existing.name, permissionsCount: existing.permissions.length }
      : null,
    after: {
      name: role.name,
      permissionsCount: role.permissions.length,
      locationScope: role.locationScope,
    },
    nowIso,
  });

  return { state, role };
}

export function duplicateRole(
  current: SystemSettingsState,
  actor: AuditActor,
  sourceRoleId: string,
  customName?: string,
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; role: RoleRecord } {
  const src = current.roles.find(r => r.id === sourceRoleId);
  if (!src) throw new SettingsError('Source role not found.', 404);
  const baseName = customName?.trim() || `${src.name} (Copy)`;
  const permissionsToCopy = src.type === 'system-owner' && !actor.isOwner ? [] : src.permissions;
  return saveRole(
    current,
    actor,
    {
      name: baseName,
      description: src.description,
      locationScope: src.locationScope,
      permissions: permissionsToCopy,
    },
    nowIso,
  );
}

export function deleteOrArchiveRole(
  current: SystemSettingsState,
  actor: AuditActor,
  roleId: string,
  mode: 'archive' | 'delete',
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const role = state.roles.find(r => r.id === roleId);
  if (!role) throw new SettingsError('Role not found.', 404);
  if (role.protected || role.type === 'system-owner') {
    throw new SettingsError(`Protected role "${role.name}" cannot be archived or deleted.`, 403);
  }

  const assignedStaff = state.staff.filter(
    s => s.status !== 'archived' && (s.roleId === roleId || s.additionalRoleIds.includes(roleId)),
  );
  const assignedInvites = state.invitations.filter(
    i => effectiveInvitationStatus(i, nowIso) === 'pending' && i.roleId === roleId,
  );
  if (assignedStaff.length > 0 || assignedInvites.length > 0) {
    throw new SettingsError(
      `Cannot ${mode} "${role.name}" while assigned to ${assignedStaff.length} staff member(s) and ${assignedInvites.length} pending invitation(s). Reassign them first.`,
    );
  }

  if (mode === 'delete') {
    if (role.type !== 'custom') {
      throw new SettingsError(
        'Default role templates cannot be permanently deleted; archive the role instead.',
      );
    }
    state.roles = state.roles.filter(r => r.id !== roleId);
  } else {
    role.archived = true;
    role.updatedAt = nowIso;
  }
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'staff',
    action: mode === 'delete' ? 'role.deleted' : 'role.archived',
    resourceType: 'role',
    resourceId: role.id,
    resourceLabel: role.name,
    description: `${mode === 'delete' ? 'Deleted' : 'Archived'} role "${role.name}".`,
    nowIso,
  });

  return state;
}

/* =========================================================
   STAFF INVITATIONS & STAFF MANAGEMENT
   ========================================================= */
export function createStaffInvitation(
  current: SystemSettingsState,
  actor: AuditActor,
  input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    jobTitle?: string;
    department?: string;
    roleId: string;
    locationAccessMode?: LocationAccessMode;
    assignedLocationIds?: string[];
    primaryLocationId?: string;
    message?: string;
  },
  validLocationIds?: readonly string[],
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; invitation: StaffInvitation } {
  const firstName = (input.firstName ?? '').trim().slice(0, 60);
  const lastName = (input.lastName ?? '').trim().slice(0, 60);
  if (!firstName || !lastName)
    throw new SettingsError('Enter both first name and last name for the invitee.');
  const normalizedEmail = validateEmail(input.email ?? '');

  const state = structuredClone(current);
  const role = state.roles.find(r => r.id === input.roleId && !r.archived);
  if (!role) throw new SettingsError('Select an active role for the invitation.');
  if (role.type === 'system-owner' && !actor.isOwner) {
    throw new SettingsError('Only an existing Store Owner may invite another Store Owner.', 403);
  }

  if (state.staff.some(s => s.status !== 'archived' && s.normalizedEmail === normalizedEmail)) {
    throw new SettingsError(`A staff account with email "${normalizedEmail}" already exists.`);
  }
  if (
    state.invitations.some(
      i =>
        effectiveInvitationStatus(i, nowIso) === 'pending' && i.normalizedEmail === normalizedEmail,
    )
  ) {
    throw new SettingsError(`A pending invitation already exists for "${normalizedEmail}".`);
  }

  const assignedLocations = input.assignedLocationIds?.length
    ? [...new Set(input.assignedLocationIds)]
    : [];
  validateValidLocations(assignedLocations, validLocationIds);
  const locationMode: LocationAccessMode =
    input.locationAccessMode === 'selected' ? 'selected' : role.locationScope;
  if (locationMode === 'selected' && assignedLocations.length === 0) {
    throw new SettingsError('Select at least one assigned store or warehouse location.');
  }
  const primaryLoc =
    input.primaryLocationId || assignedLocations[0] || validLocationIds?.[0] || 'loc-dar-main';

  const expHours = Math.max(1, state.security.invitationExpiryHours || 72);
  const expiresAt = new Date(Date.parse(nowIso) + expHours * 3600_000).toISOString();

  const invitation: StaffInvitation = {
    id: `inv-${randomUUID().slice(0, 8)}`,
    reference: nextRef(state, 'INV'),
    firstName,
    lastName,
    email: normalizedEmail,
    normalizedEmail,
    phone: (input.phone ?? '').trim().slice(0, 30),
    jobTitle: (input.jobTitle ?? '').trim().slice(0, 80) || role.name,
    department: (input.department ?? 'Operations').trim().slice(0, 80),
    roleId: role.id,
    locationAccessMode: locationMode,
    assignedLocationIds: assignedLocations,
    primaryLocationId: primaryLoc,
    message: (input.message ?? '').trim().slice(0, 400),
    status: 'pending',
    isDevelopmentPreview: true,
    emailDeliveryStatus: 'provider-unconfigured',
    createdAt: nowIso,
    expiresAt,
    updatedAt: nowIso,
    invitedByStaffId: actor.id,
    invitedByName: actor.name,
  };

  state.invitations.unshift(invitation);
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'staff',
    action: 'staff.invited',
    resourceType: 'invitation',
    resourceId: invitation.id,
    resourceLabel: `${firstName} ${lastName} (${normalizedEmail})`,
    description: `Created development staff invitation ${invitation.reference} for ${normalizedEmail} as ${role.name}.`,
    after: {
      email: normalizedEmail,
      roleId: role.id,
      roleName: role.name,
      locationAccessMode: locationMode,
      expiresAt,
    },
    nowIso,
  });

  return { state, invitation };
}

export function resendStaffInvitation(
  current: SystemSettingsState,
  actor: AuditActor,
  invitationId: string,
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; invitation: StaffInvitation } {
  const state = structuredClone(current);
  const inv = state.invitations.find(i => i.id === invitationId);
  if (!inv) throw new SettingsError('Invitation not found.', 404);
  const eff = effectiveInvitationStatus(inv, nowIso);
  if (eff === 'accepted' || eff === 'revoked') {
    throw new SettingsError(`Cannot resend an invitation with status "${eff}".`);
  }
  const expHours = Math.max(1, state.security.invitationExpiryHours || 72);
  inv.status = 'pending';
  inv.expiresAt = new Date(Date.parse(nowIso) + expHours * 3600_000).toISOString();
  inv.updatedAt = nowIso;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'staff',
    action: 'staff.invitation_resent',
    resourceType: 'invitation',
    resourceId: inv.id,
    resourceLabel: inv.email,
    description: `Renewed expiration window for staff invitation ${inv.reference} (${inv.email}).`,
    after: { expiresAt: inv.expiresAt },
    nowIso,
  });

  return { state, invitation: inv };
}

export function revokeStaffInvitation(
  current: SystemSettingsState,
  actor: AuditActor,
  invitationId: string,
  reason = 'Revoked by administrator',
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; invitation: StaffInvitation } {
  const state = structuredClone(current);
  const inv = state.invitations.find(i => i.id === invitationId);
  if (!inv) throw new SettingsError('Invitation not found.', 404);
  if (inv.status === 'accepted') throw new SettingsError('Accepted invitations cannot be revoked.');
  inv.status = 'revoked';
  inv.updatedAt = nowIso;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'staff',
    action: 'staff.invitation_revoked',
    resourceType: 'invitation',
    resourceId: inv.id,
    resourceLabel: inv.email,
    description: `Revoked staff invitation ${inv.reference} (${inv.email}).`,
    reason,
    nowIso,
  });

  return { state, invitation: inv };
}

export function acceptPreviewInvitationAsStaff(
  current: SystemSettingsState,
  actor: AuditActor,
  invitationId: string,
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; member: StaffMember } {
  const state = structuredClone(current);
  const inv = state.invitations.find(i => i.id === invitationId);
  if (!inv) throw new SettingsError('Invitation not found.', 404);
  const eff = effectiveInvitationStatus(inv, nowIso);
  if (eff !== 'pending') throw new SettingsError(`Invitation is ${eff} and cannot be activated.`);

  inv.status = 'accepted';
  inv.updatedAt = nowIso;

  const member: StaffMember = {
    id: `staff-${randomUUID().slice(0, 8)}`,
    firstName: inv.firstName,
    lastName: inv.lastName,
    email: inv.email,
    normalizedEmail: inv.normalizedEmail,
    phone: inv.phone,
    avatarKey: '',
    jobTitle: inv.jobTitle,
    department: inv.department,
    roleId: inv.roleId,
    additionalRoleIds: [],
    locationAccessMode: inv.locationAccessMode,
    assignedLocationIds: [...inv.assignedLocationIds],
    primaryLocationId: inv.primaryLocationId,
    status: 'active',
    mfaEnrolled: false,
    preferences: {
      language: 'en',
      timezone: 'Africa/Dar_es_Salaam',
      dateFormat: 'DD/MM/YYYY',
      defaultAnalyticsPreset: '30d',
      tableDensity: 'comfortable',
    },
    mutedNotificationEvents: [],
    createdAt: nowIso,
    updatedAt: nowIso,
    lastActiveAt: null,
  };

  state.staff.push(member);
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'staff',
    action: 'staff.invitation_accepted_preview',
    resourceType: 'staff',
    resourceId: member.id,
    resourceLabel: staffFullName(member),
    description: `Activated preview staff account for ${staffFullName(member)} from invitation ${inv.reference}.`,
    nowIso,
  });

  return { state, member };
}

export function updateStaffMember(
  current: SystemSettingsState,
  actor: AuditActor,
  input: {
    staffId: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    jobTitle?: string;
    department?: string;
    roleId?: string;
    additionalRoleIds?: string[];
    locationAccessMode?: LocationAccessMode;
    assignedLocationIds?: string[];
    primaryLocationId?: string;
    reason?: string;
  },
  validLocationIds?: readonly string[],
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; member: StaffMember } {
  const state = structuredClone(current);
  const member = state.staff.find(s => s.id === input.staffId);
  if (!member) throw new SettingsError('Staff member not found.', 404);

  const beforeSnap = {
    roleId: member.roleId,
    locationAccessMode: member.locationAccessMode,
    assignedLocationIds: [...member.assignedLocationIds],
    jobTitle: member.jobTitle,
    department: member.department,
  };

  // Prevent self-privilege elevation!
  if (actor.id === member.id && input.roleId && input.roleId !== member.roleId) {
    throw new SettingsError('Staff members cannot change or elevate their own assigned role.', 403);
  }
  if (actor.id === member.id && input.additionalRoleIds) {
    const same =
      input.additionalRoleIds.length === member.additionalRoleIds.length &&
      input.additionalRoleIds.every(r => member.additionalRoleIds.includes(r));
    if (!same)
      throw new SettingsError('Staff members cannot grant themselves additional roles.', 403);
  }

  const wasOwner =
    member.roleId === 'role-owner' || member.additionalRoleIds.includes('role-owner');

  if (input.roleId && input.roleId !== member.roleId) {
    const nextRole = state.roles.find(r => r.id === input.roleId && !r.archived);
    if (!nextRole) throw new SettingsError('Select a valid active role.');
    if ((wasOwner || nextRole.type === 'system-owner') && !actor.isOwner) {
      throw new SettingsError(
        'Only a Store Owner can assign or remove Store Owner privileges.',
        403,
      );
    }
    if (
      wasOwner &&
      input.roleId !== 'role-owner' &&
      !member.additionalRoleIds.includes('role-owner')
    ) {
      if (countActiveOwners(state) <= 1) {
        throw new SettingsError(
          'Cannot remove Store Owner role from the last active owner. Use a secure ownership transfer workflow.',
          409,
        );
      }
    }
    member.roleId = nextRole.id;
  }

  if (input.additionalRoleIds !== undefined) {
    const cleanAdd = [...new Set(input.additionalRoleIds)].filter(
      id => id !== member.roleId && state.roles.some(r => r.id === id && !r.archived),
    );
    if (cleanAdd.includes('role-owner') && !actor.isOwner) {
      throw new SettingsError('Only a Store Owner can grant Store Owner privileges.', 403);
    }
    member.additionalRoleIds = cleanAdd;
  }

  if (input.firstName !== undefined) {
    const fn = input.firstName.trim().slice(0, 60);
    if (!fn) throw new SettingsError('First name cannot be empty.');
    member.firstName = fn;
  }
  if (input.lastName !== undefined) {
    const ln = input.lastName.trim().slice(0, 60);
    if (!ln) throw new SettingsError('Last name cannot be empty.');
    member.lastName = ln;
  }
  if (input.email !== undefined) {
    const norm = validateEmail(input.email);
    if (
      state.staff.some(
        s => s.id !== member.id && s.status !== 'archived' && s.normalizedEmail === norm,
      )
    ) {
      throw new SettingsError(`Email "${norm}" is already assigned to another staff member.`);
    }
    member.email = norm;
    member.normalizedEmail = norm;
  }
  if (input.phone !== undefined) member.phone = input.phone.trim().slice(0, 30);
  if (input.jobTitle !== undefined) member.jobTitle = input.jobTitle.trim().slice(0, 80);
  if (input.department !== undefined) member.department = input.department.trim().slice(0, 80);

  if (input.locationAccessMode !== undefined) {
    if (
      actor.id === member.id &&
      !actor.isOwner &&
      input.locationAccessMode !== member.locationAccessMode
    ) {
      throw new SettingsError('Staff cannot widen their own location access scope.', 403);
    }
    member.locationAccessMode = input.locationAccessMode === 'selected' ? 'selected' : 'all';
  }
  if (input.assignedLocationIds !== undefined) {
    validateValidLocations(input.assignedLocationIds, validLocationIds);
    if (member.locationAccessMode === 'selected' && input.assignedLocationIds.length === 0) {
      throw new SettingsError(
        'Select at least one store or warehouse location for location-restricted staff.',
      );
    }
    member.assignedLocationIds = [...new Set(input.assignedLocationIds)];
  }
  if (input.primaryLocationId !== undefined) {
    if (input.primaryLocationId)
      validateValidLocations([input.primaryLocationId], validLocationIds);
    member.primaryLocationId =
      input.primaryLocationId || member.assignedLocationIds[0] || member.primaryLocationId;
  }

  member.updatedAt = nowIso;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'staff',
    action: beforeSnap.roleId !== member.roleId ? 'staff.role_changed' : 'staff.updated',
    resourceType: 'staff',
    resourceId: member.id,
    resourceLabel: staffFullName(member),
    description:
      beforeSnap.roleId !== member.roleId
        ? `Changed role for ${staffFullName(member)} from ${beforeSnap.roleId} to ${member.roleId}.`
        : `Updated staff profile or location access for ${staffFullName(member)}.`,
    reason: input.reason,
    before: beforeSnap,
    after: {
      roleId: member.roleId,
      locationAccessMode: member.locationAccessMode,
      assignedLocationIds: member.assignedLocationIds,
      jobTitle: member.jobTitle,
      department: member.department,
    },
    nowIso,
  });

  return { state, member };
}

export function setStaffAccountStatus(
  current: SystemSettingsState,
  actor: AuditActor,
  staffId: string,
  nextStatus: StaffStatus,
  reason = '',
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; member: StaffMember } {
  const state = structuredClone(current);
  const member = state.staff.find(s => s.id === staffId);
  if (!member) throw new SettingsError('Staff member not found.', 404);

  if (actor.id === member.id && (nextStatus === 'suspended' || nextStatus === 'archived')) {
    throw new SettingsError('You cannot suspend or archive your own active account.', 400);
  }

  const isOwnerTarget =
    member.roleId === 'role-owner' || member.additionalRoleIds.includes('role-owner');
  if (isOwnerTarget && !actor.isOwner) {
    throw new SettingsError('Only a Store Owner can change the status of an owner account.', 403);
  }
  if (
    isOwnerTarget &&
    member.status === 'active' &&
    (nextStatus === 'suspended' || nextStatus === 'archived')
  ) {
    if (countActiveOwners(state) <= 1) {
      throw new SettingsError('The last active Store Owner cannot be suspended or archived.', 409);
    }
  }

  const prevStatus = member.status;
  member.status = nextStatus;
  member.updatedAt = nowIso;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'staff',
    action: `staff.${nextStatus}`,
    resourceType: 'staff',
    resourceId: member.id,
    resourceLabel: staffFullName(member),
    description: `Changed account status for ${staffFullName(member)} from ${prevStatus} to ${nextStatus} (historical references preserved).`,
    reason,
    before: { status: prevStatus },
    after: { status: nextStatus },
    nowIso,
  });

  return { state, member };
}

export function updatePersonalProfile(
  current: SystemSettingsState,
  staffId: string,
  input: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    jobTitle?: string;
    avatarKey?: string;
    preferences?: Partial<StaffPersonalPreferences>;
    mutedNotificationEvents?: string[];
  },
  nowIso = new Date().toISOString(),
): { state: SystemSettingsState; member: StaffMember } {
  const state = structuredClone(current);
  const member = state.staff.find(s => s.id === staffId);
  if (!member) throw new SettingsError('Active staff profile not found.', 404);

  // Strictly ignores roleId, additionalRoleIds, locationAccessMode, status — zero self-elevation possible!
  if (input.firstName !== undefined) {
    const fn = input.firstName.trim().slice(0, 60);
    if (!fn) throw new SettingsError('First name is required.');
    member.firstName = fn;
  }
  if (input.lastName !== undefined) {
    const ln = input.lastName.trim().slice(0, 60);
    if (!ln) throw new SettingsError('Last name is required.');
    member.lastName = ln;
  }
  if (input.phone !== undefined) member.phone = input.phone.trim().slice(0, 30);
  if (input.jobTitle !== undefined) member.jobTitle = input.jobTitle.trim().slice(0, 80);
  if (input.avatarKey !== undefined) member.avatarKey = input.avatarKey.trim().slice(0, 200);
  if (input.preferences) {
    member.preferences = {
      ...member.preferences,
      ...(input.preferences.language === 'sw' || input.preferences.language === 'en'
        ? { language: input.preferences.language }
        : {}),
      ...(input.preferences.dateFormat ? { dateFormat: input.preferences.dateFormat } : {}),
      ...(input.preferences.defaultAnalyticsPreset
        ? { defaultAnalyticsPreset: input.preferences.defaultAnalyticsPreset }
        : {}),
      ...(input.preferences.tableDensity === 'compact' ||
      input.preferences.tableDensity === 'comfortable'
        ? { tableDensity: input.preferences.tableDensity }
        : {}),
    };
  }
  if (input.mutedNotificationEvents !== undefined) {
    member.mutedNotificationEvents = [...new Set(input.mutedNotificationEvents)];
  }
  member.updatedAt = nowIso;
  state.updatedAt = nowIso;
  return { state, member };
}

/* =========================================================
   STORE, COMMERCE, SECURITY, FEATURE & MAINTENANCE UPDATES
   ========================================================= */
export function updateGeneralSettings(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<GeneralStoreSettings>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.general);
  const storeDisplayName = (patch.storeDisplayName ?? state.general.storeDisplayName)
    .trim()
    .slice(0, 80);
  if (!storeDisplayName) throw new SettingsError('Store display name is required.');
  if (patch.contactEmail && patch.contactEmail.trim()) validateEmail(patch.contactEmail);

  state.general = {
    ...state.general,
    ...patch,
    storeDisplayName,
    defaultCurrency: 'TZS',
    timezone: 'Africa/Dar_es_Salaam',
  };
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.general.updated',
    resourceType: 'settings',
    resourceId: 'general',
    resourceLabel: 'General Store Settings',
    description: `Updated general store configuration for ${storeDisplayName}.`,
    before,
    after: state.general,
    nowIso,
  });
  return state;
}

export function updateBusinessInformation(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<PrivateBusinessInformation>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.business);
  if (patch.privateContactEmail && patch.privateContactEmail.trim())
    validateEmail(patch.privateContactEmail);

  state.business = {
    ...state.business,
    ...patch,
    tradingName:
      (patch.tradingName ?? state.business.tradingName).trim().slice(0, 120) ||
      state.general.storeDisplayName,
  };
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.business.updated',
    resourceType: 'settings',
    resourceId: 'business',
    resourceLabel: 'Business Information',
    description: 'Updated private business registration and address information.',
    before,
    after: state.business,
    nowIso,
  });
  return state;
}

export function updateLocationCapability(
  current: SystemSettingsState,
  actor: AuditActor,
  cap: LocationExtendedCapability,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  if (!cap.locationId.trim()) throw new SettingsError('Location ID is required.');
  const state = structuredClone(current);
  const prev = state.locationCapabilities[cap.locationId] ?? null;
  state.locationCapabilities[cap.locationId] = {
    locationId: cap.locationId,
    ward: (cap.ward ?? '').trim().slice(0, 80),
    contactPerson: (cap.contactPerson ?? '').trim().slice(0, 80),
    operatingHours: (cap.operatingHours ?? '').trim().slice(0, 120),
    supportsStorage: Boolean(cap.supportsStorage),
    supportsFulfillment: Boolean(cap.supportsFulfillment),
    supportsPickup: Boolean(cap.supportsPickup),
    supportsPersonalization: Boolean(cap.supportsPersonalization),
    supportsManualSales: Boolean(cap.supportsManualSales),
  };
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.location.updated',
    resourceType: 'location',
    resourceId: cap.locationId,
    resourceLabel: cap.locationId,
    description: `Updated operational capabilities for location ${cap.locationId}.`,
    before: prev,
    after: state.locationCapabilities[cap.locationId],
    nowIso,
  });
  return state;
}

export function updateLocalizationSettings(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<LocalizationSettings>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.localization);
  state.localization = {
    ...state.localization,
    ...patch,
    currencyCode: 'TZS',
    timezone: 'Africa/Dar_es_Salaam',
  };
  state.general.dateFormat = state.localization.dateFormat;
  state.general.timeFormat = state.localization.timeFormat;
  state.general.defaultLanguage = state.localization.defaultLanguage;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.localization.updated',
    resourceType: 'settings',
    resourceId: 'localization',
    resourceLabel: 'Currency, Language & Timezone',
    description:
      'Updated localization display preferences (historical TZS order snapshots unchanged).',
    before,
    after: state.localization,
    nowIso,
  });
  return state;
}

export function updateTaxSettings(
  current: SystemSettingsState,
  actor: AuditActor,
  input: {
    enabled: boolean;
    taxBasis: TaxSettings['taxBasis'];
    rules: TaxRule[];
  },
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.taxes);

  const cleanRules: TaxRule[] = (input.rules ?? []).map(r => {
    const name = (r.name ?? '').trim().slice(0, 80);
    if (!name) throw new SettingsError('Every tax rule must have a name.');
    const ratePct = Number(r.ratePct);
    if (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 100) {
      throw new SettingsError(`Tax percentage for "${name}" must be between 0% and 100%.`);
    }
    return {
      id: r.id?.trim() || `tax-${randomUUID().slice(0, 6)}`,
      name,
      ratePct,
      inclusive: Boolean(r.inclusive),
      eligibleCategories: r.eligibleCategories?.length ? r.eligibleCategories : ['all'],
      effectiveFrom: r.effectiveFrom || nowIso.slice(0, 10),
      active: Boolean(r.active),
    };
  });

  state.taxes = {
    enabled: Boolean(input.enabled),
    taxBasis: input.taxBasis ?? 'merchandise-after-discount',
    rules: cleanRules,
  };
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.taxes.updated',
    resourceType: 'settings',
    resourceId: 'taxes',
    resourceLabel: 'Tax Configuration',
    description: `Updated tax settings (enabled: ${state.taxes.enabled}, rules: ${cleanRules.length}; historical orders unchanged).`,
    before,
    after: state.taxes,
    nowIso,
  });
  return state;
}

export function updateOrderSettings(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<OrderModuleSettings>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.orders);
  const prefix = (patch.referencePrefix ?? state.orders.referencePrefix)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!prefix || prefix.length > 8) {
    throw new SettingsError(
      'Order reference prefix must be 1–8 alphanumeric characters (e.g. JTZ).',
    );
  }
  const unpaidHours = Number(patch.unpaidExpirationHours ?? state.orders.unpaidExpirationHours);
  const resMinutes = Number(
    patch.reservationDurationMinutes ?? state.orders.reservationDurationMinutes,
  );
  if (!Number.isFinite(unpaidHours) || unpaidHours < 1 || unpaidHours > 720) {
    throw new SettingsError('Unpaid order expiration must be between 1 and 720 hours.');
  }
  if (!Number.isFinite(resMinutes) || resMinutes < 5 || resMinutes > 10_080) {
    throw new SettingsError('Reservation duration must be between 5 and 10,080 minutes.');
  }

  state.orders = {
    ...state.orders,
    ...patch,
    referencePrefix: prefix,
    unpaidExpirationHours: Math.round(unpaidHours),
    reservationDurationMinutes: Math.round(resMinutes),
  };
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.orders.updated',
    resourceType: 'settings',
    resourceId: 'orders',
    resourceLabel: 'Order Settings',
    description: `Updated order settings (prefix: ${prefix}, reservation: ${Math.round(resMinutes)}m).`,
    before,
    after: state.orders,
    nowIso,
  });
  return state;
}

export function updateCheckoutSettings(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<CheckoutModuleSettings>,
  options?: { hasActiveMobileMoneyOrHomeDelivery?: boolean },
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.checkout);
  const next: CheckoutModuleSettings = {
    ...state.checkout,
    ...patch,
    // Strictly never auto-enroll customers in marketing communications!
    marketingConsentDefaultOptIn: false,
  };

  if (!next.requirePhone && (options?.hasActiveMobileMoneyOrHomeDelivery ?? true)) {
    throw new SettingsError(
      'Telephone number cannot be disabled because Tanzania mobile money and rider/courier delivery require a customer phone number.',
    );
  }
  if (next.accountRequirement === 'required') {
    next.guestCheckoutEnabled = false;
  }
  if (
    !next.guestCheckoutEnabled &&
    !state.features.customerRegistration &&
    !state.customers.registrationEnabled
  ) {
    throw new SettingsError(
      'Cannot disable guest checkout when customer account registration is also disabled.',
    );
  }

  state.checkout = next;
  state.features.guestCheckout = next.guestCheckoutEnabled;
  state.features.discountCodes = next.discountCodesEnabled;
  state.features.customerPickup = next.customerPickupEnabled;
  state.customers.guestCheckoutEnabled = next.guestCheckoutEnabled;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.checkout.updated',
    resourceType: 'settings',
    resourceId: 'checkout',
    resourceLabel: 'Checkout Settings',
    description: `Updated checkout configuration (guest checkout: ${next.guestCheckoutEnabled}, promo codes: ${next.discountCodesEnabled}).`,
    before,
    after: state.checkout,
    nowIso,
  });
  return state;
}

export function updateCustomerSettings(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<CustomerModuleSettings>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.customers);
  const next: CustomerModuleSettings = { ...state.customers, ...patch };
  if (next.passwordMinLength < 8 || next.passwordMinLength > 64) {
    throw new SettingsError(
      'Customer minimum password length must be between 8 and 64 characters.',
    );
  }
  if (!next.registrationEnabled && !next.guestCheckoutEnabled) {
    throw new SettingsError(
      'At least one of Customer Registration or Guest Checkout must remain enabled.',
    );
  }

  state.customers = next;
  state.features.customerRegistration = next.registrationEnabled;
  state.features.guestCheckout = next.guestCheckoutEnabled;
  state.checkout.guestCheckoutEnabled = next.guestCheckoutEnabled;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.customers.updated',
    resourceType: 'settings',
    resourceId: 'customers',
    resourceLabel: 'Customer Account Settings',
    description: `Updated customer account settings (registration: ${next.registrationEnabled}).`,
    before,
    after: state.customers,
    nowIso,
  });
  return state;
}

export function updatePersonalizationSettings(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<PersonalizationModuleSettings>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.personalization);
  const fee = Math.round(Number(patch.defaultFee ?? state.personalization.defaultFee));
  const maxLen = Math.round(Number(patch.maxNameLength ?? state.personalization.maxNameLength));
  const minNum = Math.round(Number(patch.minNumber ?? state.personalization.minNumber));
  const maxNum = Math.round(Number(patch.maxNumber ?? state.personalization.maxNumber));

  if (!Number.isSafeInteger(fee) || fee < 0)
    throw new SettingsError('Default personalization fee must be a non-negative whole TZS amount.');
  if (maxLen < 1 || maxLen > 24)
    throw new SettingsError('Maximum name length must be between 1 and 24 characters.');
  if (minNum < 0 || maxNum > 99 || minNum > maxNum)
    throw new SettingsError('Allowed jersey number range must be within 0–99.');

  state.personalization = {
    ...state.personalization,
    ...patch,
    defaultFee: fee,
    maxNameLength: maxLen,
    minNumber: minNum,
    maxNumber: maxNum,
  };
  state.features.personalization = state.personalization.enabled;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.personalization.updated',
    resourceType: 'settings',
    resourceId: 'personalization',
    resourceLabel: 'Personalization Settings',
    description: `Updated jersey personalization defaults (enabled: ${state.personalization.enabled}, default fee: TZS ${fee.toLocaleString('en-TZ')}; existing product overrides & historical orders unchanged).`,
    before,
    after: state.personalization,
    nowIso,
  });
  return state;
}

export function updateNotificationPreferences(
  current: SystemSettingsState,
  actor: AuditActor,
  preferences: NotificationEventPreference[],
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  state.notificationPreferences = preferences.map(p => ({
    ...p,
    inApp: Boolean(p.inApp),
    email: Boolean(p.email),
    sms: Boolean(p.sms),
    whatsapp: Boolean(p.whatsapp),
    push: Boolean(p.push),
  }));
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.notifications.updated',
    resourceType: 'settings',
    resourceId: 'notifications',
    resourceLabel: 'Notification Preferences',
    description: 'Updated administrative notification event channel preferences.',
    nowIso,
  });
  return state;
}

export function markNotificationsRead(
  current: SystemSettingsState,
  notificationIds: readonly string[],
): SystemSettingsState {
  const state = structuredClone(current);
  const merged = new Set([...state.readNotificationIds, ...notificationIds]);
  state.readNotificationIds = [...merged].slice(-500);
  return state;
}

export function updateIntegrationConfig(
  current: SystemSettingsState,
  actor: AuditActor,
  input: {
    integrationId: string;
    enabled: boolean;
    environment: 'sandbox' | 'production';
    publicConfig: Record<string, string>;
  },
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const target = state.integrations.find(i => i.id === input.integrationId);
  if (!target) throw new SettingsError('Integration provider not found.', 404);

  const cleanPublic: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.publicConfig ?? {})) {
    if (/(?:secret|private|password|token|api_?key)/i.test(k)) {
      throw new SettingsError(
        `Private credential field "${k}" cannot be stored in frontend/public configuration. Store secrets in backend environment variables only.`,
      );
    }
    cleanPublic[k] = String(v ?? '')
      .trim()
      .slice(0, 200);
  }

  const before = {
    enabled: target.enabled,
    environment: target.environment,
    status: target.status,
    publicConfig: target.publicConfig,
  };
  target.enabled = Boolean(input.enabled);
  target.environment = input.environment === 'production' ? 'production' : 'sandbox';
  target.publicConfig = cleanPublic;

  const hasPublicValues = Object.values(cleanPublic).every(v => v.length > 0);
  let nextStatus: IntegrationConnectionStatus;
  if (!target.enabled) {
    nextStatus = 'disabled';
  } else if (!hasPublicValues) {
    nextStatus = 'incomplete';
  } else {
    // NEVER claim "connected" without a verified backend handshake!
    nextStatus = target.lastVerifiedAt ? 'connected' : 'configured-unverified';
  }
  target.status = nextStatus;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'integration.updated',
    resourceType: 'integration',
    resourceId: target.id,
    resourceLabel: target.name,
    description: `Updated integration metadata for ${target.name} (${target.environment}, status: ${target.status}).`,
    before,
    after: {
      enabled: target.enabled,
      environment: target.environment,
      status: target.status,
      publicConfig: target.publicConfig,
    },
    nowIso,
  });
  return state;
}

export function updateSecurityPolicies(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<SecurityPolicySettings>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.security);
  const next: SecurityPolicySettings = { ...state.security, ...patch };
  if (next.passwordMinLength < 10 || next.passwordMinLength > 64) {
    throw new SettingsError(
      'Administrative password minimum length must be between 10 and 64 characters.',
    );
  }
  if (next.sessionDurationHours < 1 || next.sessionDurationHours > 168) {
    throw new SettingsError('Session duration must be between 1 and 168 hours.');
  }
  if (next.invitationExpiryHours < 1 || next.invitationExpiryHours > 336) {
    throw new SettingsError('Invitation expiration must be between 1 and 336 hours.');
  }

  state.security = next;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'security',
    action: 'security.policies.updated',
    resourceType: 'security',
    resourceId: 'policies',
    resourceLabel: 'Administrative Security Policies',
    description: `Updated security policy configuration (MFA: ${next.mfaPolicy}, invite expiry: ${next.invitationExpiryHours}h).`,
    before,
    after: state.security,
    nowIso,
  });
  return state;
}

export function updateFeatureConfiguration(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<FeatureFlagsConfiguration>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.features);
  const next: FeatureFlagsConfiguration = { ...state.features, ...patch };

  if (
    !next.guestCheckout &&
    !next.customerRegistration &&
    state.maintenance.availabilityMode === 'open'
  ) {
    throw new SettingsError(
      'Cannot disable both Guest Checkout and Customer Registration simultaneously while checkout is open.',
    );
  }

  state.features = next;
  state.checkout.guestCheckoutEnabled = next.guestCheckout;
  state.checkout.discountCodesEnabled = next.discountCodes;
  state.checkout.customerPickupEnabled = next.customerPickup;
  state.customers.registrationEnabled = next.customerRegistration;
  state.customers.guestCheckoutEnabled = next.guestCheckout;
  state.personalization.enabled = next.personalization;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'settings',
    action: 'settings.features.updated',
    resourceType: 'features',
    resourceId: 'features',
    resourceLabel: 'Feature Management',
    description:
      'Updated storefront and commerce feature availability flags (historical orders, jobs and payments preserved).',
    before,
    after: state.features,
    nowIso,
  });
  return state;
}

export function updateMaintenanceConfiguration(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<MaintenanceConfiguration>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.maintenance);
  const title = (patch.title ?? state.maintenance.title).trim().slice(0, 120);
  const message = (patch.message ?? state.maintenance.message).trim().slice(0, 500);
  if (!title || !message)
    throw new SettingsError(
      'Provide both a customer-facing title and message for maintenance configuration.',
    );

  state.maintenance = {
    ...state.maintenance,
    ...patch,
    title,
    message,
  };
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'maintenance',
    action: 'maintenance.mode.updated',
    resourceType: 'maintenance',
    resourceId: 'store-availability',
    resourceLabel: 'Store Availability',
    description: `Changed store availability mode from "${before.availabilityMode}" to "${state.maintenance.availabilityMode}".`,
    before,
    after: state.maintenance,
    nowIso,
  });
  return state;
}

export function updateDataRetention(
  current: SystemSettingsState,
  actor: AuditActor,
  patch: Partial<DataRetentionSettings>,
  nowIso = new Date().toISOString(),
): SystemSettingsState {
  const state = structuredClone(current);
  const before = structuredClone(state.dataRetention);
  const next: DataRetentionSettings = { ...state.dataRetention, ...patch };
  if (next.activityLogDays < 30 || next.archivedRecordDays < 90) {
    throw new SettingsError(
      'Retention windows must be at least 30 days for activity logs and 90 days for archived records.',
    );
  }
  state.dataRetention = next;
  state.updatedAt = nowIso;

  appendActivityEvent(state, actor, {
    category: 'data',
    action: 'data.retention.updated',
    resourceType: 'settings',
    resourceId: 'data-retention',
    resourceLabel: 'Data Retention Policy',
    description: `Updated retention policy (activity logs: ${next.activityLogDays}d, archived records: ${next.archivedRecordDays}d).`,
    before,
    after: state.dataRetention,
    nowIso,
  });
  return state;
}

export function exportStaffCsv(state: SystemSettingsState): string {
  const roleMap = new Map(state.roles.map(r => [r.id, r.name]));
  const columns = [
    { key: 'name', label: 'Staff member' },
    { key: 'email', label: 'Email' },
    { key: 'role', label: 'Primary role' },
    { key: 'department', label: 'Department' },
    { key: 'jobTitle', label: 'Job title' },
    { key: 'locationMode', label: 'Location scope' },
    { key: 'status', label: 'Status' },
    { key: 'createdAt', label: 'Created date' },
  ];
  const rows = state.staff.map(s => ({
    name: staffFullName(s),
    email: s.email,
    role: roleMap.get(s.roleId) ?? s.roleId,
    department: s.department,
    jobTitle: s.jobTitle,
    locationMode:
      s.locationAccessMode === 'all' ? 'All locations' : s.assignedLocationIds.join('; '),
    status: s.status,
    createdAt: s.createdAt.slice(0, 10),
  }));
  return serializeFormulaSafeCsv(columns, rows);
}

export function exportSanitizedConfigurationJson(state: SystemSettingsState): string {
  const payload = redactSensitiveValues({
    exportedAt: new Date().toISOString(),
    general: state.general,
    localization: state.localization,
    taxes: state.taxes,
    orders: state.orders,
    checkout: state.checkout,
    customers: state.customers,
    personalization: state.personalization,
    features: state.features,
    maintenance: state.maintenance,
    security: state.security,
    dataRetention: state.dataRetention,
    roles: state.roles.map(r => ({
      id: r.id,
      name: r.name,
      type: r.type,
      locationScope: r.locationScope,
      permissions: r.permissions,
    })),
    integrations: state.integrations.map(i => ({
      id: i.id,
      name: i.name,
      enabled: i.enabled,
      environment: i.environment,
      status: i.status,
      publicConfig: i.publicConfig,
      secretEnvKeys: i.secretEnvKeys,
    })),
  });
  return JSON.stringify(payload, null, 2);
}

export { sanitizeSpreadsheetCell, PERMISSION_IDS };
