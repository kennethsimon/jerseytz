'use client';

import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { PreviewAccess } from '../../lib/access';
import { canAccessRoute, type GranularPermission } from '../../lib/settings/permissions';

type PermissionContextValue = {
  staff: PreviewAccess;
  permissions: ReadonlySet<GranularPermission>;
  can: (permission: GranularPermission) => boolean;
  canAny: (required: readonly GranularPermission[]) => boolean;
  canAll: (required: readonly GranularPermission[]) => boolean;
  canAccessLocation: (locationId: string) => boolean;
  canAccessPath: (path: string) => boolean;
};

const PermissionContext = createContext<PermissionContextValue | null>(null);

export function PermissionProvider({
  staff,
  children,
}: {
  staff: PreviewAccess;
  children: ReactNode;
}) {
  const value = useMemo<PermissionContextValue>(() => {
    const set = new Set<GranularPermission>(staff.permissions);
    return {
      staff,
      permissions: set,
      can: (p: GranularPermission) => set.has(p),
      canAny: (req: readonly GranularPermission[]) => req.length === 0 || req.some(p => set.has(p)),
      canAll: (req: readonly GranularPermission[]) => req.every(p => set.has(p)),
      canAccessLocation: (locationId: string) =>
        staff.isOwner || staff.locationAccessMode === 'all' || staff.assignedLocationIds.includes(locationId) || staff.primaryLocationId === locationId,
      canAccessPath: (path: string) => canAccessRoute(path, set),
    };
  }, [staff]);

  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>;
}

export function usePermissions(): PermissionContextValue {
  const ctx = useContext(PermissionContext);
  if (!ctx) {
    const empty = new Set<GranularPermission>();
    return {
      staff: {
        mode: 'preview',
        staffId: '',
        name: 'Unknown',
        email: '',
        roleId: '',
        roleLabel: 'Restricted',
        isOwner: false,
        permissions: [],
        locationAccessMode: 'selected',
        assignedLocationIds: [],
        primaryLocationId: '',
      },
      permissions: empty,
      can: () => false,
      canAny: () => false,
      canAll: () => false,
      canAccessLocation: () => false,
      canAccessPath: () => false,
    };
  }
  return ctx;
}

export function useCan(permission: GranularPermission): boolean {
  return usePermissions().can(permission);
}

export function PermissionGate({
  anyOf,
  allOf,
  fallback = null,
  children,
}: {
  anyOf?: readonly GranularPermission[];
  allOf?: readonly GranularPermission[];
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const { canAny, canAll } = usePermissions();
  if (anyOf && !canAny(anyOf)) return <>{fallback}</>;
  if (allOf && !canAll(allOf)) return <>{fallback}</>;
  return <>{children}</>;
}

export function AccessDeniedView({
  staffName,
  roleLabel,
  attemptedPath,
}: {
  staffName: string;
  roleLabel: string;
  attemptedPath: string;
}) {
  return (
    <section
      className="admin-panel"
      style={{
        maxWidth: 560,
        margin: '42px auto',
        padding: '28px 26px',
        display: 'grid',
        gap: 12,
      }}
      aria-labelledby="access-denied-heading"
    >
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--admin-red-text)', fontWeight: 700, fontSize: 12 }}>
        <ShieldAlert size={18} /> Access restricted
      </div>
      <h1 id="access-denied-heading" style={{ fontSize: 21, fontWeight: 750, letterSpacing: '-0.03em' }}>
        Your assigned role does not have permission to view this workspace
      </h1>
      <p style={{ color: 'var(--admin-secondary)', fontSize: 13 }}>
        Signed in as <strong>{staffName}</strong> (<strong>{roleLabel}</strong>). Direct access to <code>{attemptedPath}</code> requires additional role permissions granted by a Store Owner or Administrator.
      </p>
      <p style={{ color: 'var(--admin-muted)', fontSize: 11.5 }}>
        Note: Frontend route guards provide immediate UX clarity; in production, the NestJS API enforces identical permission checks independently on every endpoint.
      </p>
      <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
        <Link href="/admin" className="catalog-button catalog-primary">
          Return to Overview
        </Link>
        <Link href="/admin/profile" className="catalog-button">
          View my role & permissions
        </Link>
      </div>
    </section>
  );
}
