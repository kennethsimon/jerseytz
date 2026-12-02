import 'server-only';
import { notFound } from 'next/navigation';
import { isAdminPreviewEnabled } from '@jerseytz/config';
import type { GranularPermission } from './settings/permissions';

export type LegacyStaffPermission =
  | 'dashboard:read'
  | 'catalogue:read'
  | 'catalogue:write'
  | 'inventory:read'
  | 'inventory:write'
  | 'orders:read'
  | 'orders:write'
  | 'customers:read'
  | 'customers:write'
  | 'payments:read'
  | 'payments:write'
  | 'delivery:read'
  | 'delivery:write'
  | 'marketing:read'
  | 'marketing:write'
  | 'subscribers:export'
  | 'cms:read'
  | 'cms:write'
  | 'cms:publish'
  | 'media:write'
  | 'seo:write'
  | 'analytics:read'
  | 'finance:read'
  | 'customers:analytics'
  | 'reports:read'
  | 'reports:write'
  | 'settings:read'
  | 'settings:write'
  | 'staff:read'
  | 'staff:write';

export type StaffPermission = LegacyStaffPermission | GranularPermission;
export type StaffSession = Readonly<{
  id: string;
  name: string;
  roleLabel: string;
  permissions: readonly StaffPermission[];
  expiresAt: string;
}>;

export interface StaffAuthentication {
  readStaffSession(): Promise<StaffSession | null>;
}

export type PreviewAccess = Readonly<{
  mode: 'preview' | 'authenticated';
  staffId: string;
  name: string;
  email: string;
  roleId: string;
  roleLabel: string;
  isOwner: boolean;
  mfaEnrolled?: boolean;
  permissions: readonly GranularPermission[];
  locationAccessMode: 'all' | 'selected';
  assignedLocationIds: readonly string[];
  primaryLocationId: string;
}>;

const legacySet = new Set<string>([
  'dashboard:read',
  'catalogue:read',
  'catalogue:write',
  'inventory:read',
  'inventory:write',
  'orders:read',
  'orders:write',
  'customers:read',
  'customers:write',
  'payments:read',
  'payments:write',
  'delivery:read',
  'delivery:write',
  'marketing:read',
  'marketing:write',
  'subscribers:export',
  'cms:read',
  'cms:write',
  'cms:publish',
  'media:write',
  'seo:write',
  'analytics:read',
  'finance:read',
  'customers:analytics',
  'reports:read',
  'reports:write',
  'settings:read',
  'settings:write',
  'staff:read',
  'staff:write',
]);

/**
 * Enforces fail-closed protection on unmigrated local-JSON business modules (Phases 12.3–12.8).
 * Even an authenticated staff session NEVER unlocks `.dev-data` file persistence in production!
 */
export function assertDevelopmentPreviewEnabled(): void {
  if (!isAdminPreviewEnabled()) {
    notFound();
  }
}

export function requireAdminPreview(permission: StaffPermission): PreviewAccess {
  assertDevelopmentPreviewEnabled();
  if (!legacySet.has(permission) && !permission.includes('.')) {
    notFound();
  }
  return {
    mode: 'preview',
    staffId: 'staff-owner',
    name: 'Preview workspace',
    email: 'owner.preview@jerseytz.local',
    roleId: 'role-owner',
    roleLabel: 'Local development',
    isOwner: true,
    permissions: [],
    locationAccessMode: 'all',
    assignedLocationIds: ['dev-main'],
    primaryLocationId: 'dev-main',
  };
}
