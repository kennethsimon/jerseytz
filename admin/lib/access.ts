import 'server-only';
import { notFound } from 'next/navigation';

export type StaffPermission =
  | 'dashboard:read' | 'catalogue:read' | 'catalogue:write'
  | 'inventory:read' | 'inventory:write' | 'orders:read' | 'orders:write'
  | 'customers:read' | 'customers:write' | 'payments:read' | 'payments:write'
  | 'delivery:read' | 'delivery:write';
export type StaffSession = Readonly<{ id: string; name: string; roleLabel: string; permissions: readonly StaffPermission[]; expiresAt: string }>;

export interface StaffAuthentication {
  // Resolve the session and permissions using the staff service on the server.
  readStaffSession(): Promise<StaffSession | null>;
}

export type PreviewAccess = Readonly<{ mode: 'preview'; name: string; roleLabel: string }>;

const allPermissions: readonly StaffPermission[] = [
  'dashboard:read', 'catalogue:read', 'catalogue:write',
  'inventory:read', 'inventory:write', 'orders:read', 'orders:write',
  'customers:read', 'customers:write', 'payments:read', 'payments:write',
  'delivery:read', 'delivery:write',
];

export function requireAdminPreview(permission: StaffPermission): PreviewAccess {
  if (!allPermissions.includes(permission) || process.env.NODE_ENV !== 'development' || process.env.JERSEYTZ_ADMIN_PREVIEW !== '1') notFound();
  return { mode: 'preview', name: 'Preview workspace', roleLabel: 'Local development' };
}
