import { cookies } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { isAdminPreviewEnabled, isSameOriginRequest } from '@jerseytz/config';
import { serializeFormulaSafeCsv } from '../../../lib/analytics/reports';
import { catalogueDirectory, localRepository } from '../../../lib/catalogue/repository';
import { localCustomersRepository } from '../../../lib/customers/repository';
import { localDeliveryRepository } from '../../../lib/delivery/repository';
import { localInventoryRepository } from '../../../lib/inventory/repository';
import { deleteLocation, InventoryError, saveLocation } from '../../../lib/inventory/operations';
import { localOrdersRepository } from '../../../lib/orders/repository';
import { localPaymentsRepository } from '../../../lib/payments/repository';
import {
  acceptPreviewInvitationAsStaff,
  createStaffInvitation,
  deleteOrArchiveRole,
  duplicateRole,
  exportSanitizedConfigurationJson,
  exportStaffCsv,
  markNotificationsRead,
  resendStaffInvitation,
  revokeStaffInvitation,
  saveRole,
  setStaffAccountStatus,
  SettingsError,
  updateBusinessInformation,
  updateCheckoutSettings,
  updateCustomerSettings,
  updateDataRetention,
  updateFeatureConfiguration,
  updateGeneralSettings,
  updateIntegrationConfig,
  updateLocalizationSettings,
  updateLocationCapability,
  updateMaintenanceConfiguration,
  updateNotificationPreferences,
  updateOrderSettings,
  updatePersonalizationSettings,
  updatePersonalProfile,
  updateSecurityPolicies,
  updateStaffMember,
  updateTaxSettings,
} from '../../../lib/settings/operations';
import type { GranularPermission } from '../../../lib/settings/permissions';
import { localSettingsRepository } from '../../../lib/settings/repository';
import { DEV_ROLE_PREVIEW_COOKIE, resolveActiveStaffContext } from '../../../lib/settings/server';
import { saveStorefrontSettings } from '../../../lib/storefront/operations';
import { localStorefrontRepository } from '../../../lib/storefront/repository';

function ensurePerm(held: ReadonlySet<GranularPermission>, anyOf: readonly GranularPermission[]) {
  if (anyOf.length === 0) return;
  if (!anyOf.some(p => held.has(p))) {
    throw new SettingsError(`Insufficient permissions. Required one of: ${anyOf.join(', ')}.`, 403);
  }
}

export async function GET(request: Request) {
  if (!isAdminPreviewEnabled()) {
    return new Response('Not Found', { status: 404 });
  }
  try {
    const ctx = await resolveActiveStaffContext();
    const url = new URL(request.url);
    const exportType = url.searchParams.get('export');
    const dir = catalogueDirectory(process.cwd());

    if (exportType) {
      const bom = '\uFEFF';
      const today = new Date().toISOString().slice(0, 10);

      if (exportType === 'config-json') {
        ensurePerm(ctx.permissionsSet, ['data.export', 'settings.manage']);
        return new Response(exportSanitizedConfigurationJson(ctx.settings), {
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="jerseytz-config-sanitized-${today}.json"`,
            'Cache-Control': 'no-store',
          },
        });
      }

      if (exportType === 'staff-csv') {
        ensurePerm(ctx.permissionsSet, ['staff.read', 'data.export']);
        return new Response(`${bom}${exportStaffCsv(ctx.settings)}`, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="jerseytz-staff-${today}.csv"`,
            'Cache-Control': 'no-store',
          },
        });
      }

      if (exportType === 'products-csv') {
        ensurePerm(ctx.permissionsSet, ['products.read', 'data.export']);
        const canSeeCost = ctx.permissionsSet.has('products.view_cost');
        const cat = await localRepository(dir).read();
        const cols = [
          { key: 'id', label: 'Product ID' },
          { key: 'name', label: 'Name' },
          { key: 'category', label: 'Category' },
          { key: 'season', label: 'Season' },
          { key: 'edition', label: 'Edition' },
          { key: 'price', label: 'Price (TZS)' },
          ...(canSeeCost ? [{ key: 'cost', label: 'Unit cost (TZS)' }] : []),
          { key: 'status', label: 'Status' },
        ];
        const rows = cat.products.map(p => ({
          id: p.id,
          name: p.name,
          category: p.category,
          season: p.season,
          edition: p.edition,
          price: p.price,
          ...(canSeeCost ? { cost: p.cost } : {}),
          status: p.status,
        }));
        return new Response(`${bom}${serializeFormulaSafeCsv(cols, rows)}`, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="jerseytz-products-${today}.csv"`,
          },
        });
      }

      if (exportType === 'orders-csv') {
        ensurePerm(ctx.permissionsSet, ['orders.export', 'data.export']);
        const ord = await localOrdersRepository(dir).read();
        const cols = [
          { key: 'reference', label: 'Order reference' },
          { key: 'createdAt', label: 'Created at' },
          { key: 'source', label: 'Source' },
          { key: 'status', label: 'Status' },
          { key: 'paymentStatus', label: 'Payment status' },
          { key: 'fulfillmentStatus', label: 'Fulfillment status' },
          { key: 'region', label: 'Region' },
          { key: 'total', label: 'Total (TZS)' },
        ];
        const rows = ord.orders.map(o => ({
          reference: o.reference,
          createdAt: o.createdAt,
          source: o.source,
          status: o.status,
          paymentStatus: o.paymentStatus,
          fulfillmentStatus: o.fulfillmentStatus,
          region: o.address.region,
          total: o.total,
        }));
        return new Response(`${bom}${serializeFormulaSafeCsv(cols, rows)}`, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="jerseytz-orders-${today}.csv"`,
          },
        });
      }

      if (exportType === 'customers-csv') {
        ensurePerm(ctx.permissionsSet, ['customers.export']);
        const cust = await localCustomersRepository(dir).read();
        const cols = [
          { key: 'name', label: 'Customer' },
          { key: 'phone', label: 'Phone' },
          { key: 'email', label: 'Email' },
          { key: 'status', label: 'Status' },
          { key: 'createdAt', label: 'Registered at' },
        ];
        const rows = cust.customers.map(c => ({
          name: `${c.firstName} ${c.lastName}`.trim(),
          phone: c.phone,
          email: c.email,
          status: c.status,
          createdAt: c.createdAt,
        }));
        return new Response(`${bom}${serializeFormulaSafeCsv(cols, rows)}`, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="jerseytz-customers-${today}.csv"`,
          },
        });
      }

      if (exportType === 'payments-csv' || exportType === 'refunds-csv') {
        ensurePerm(ctx.permissionsSet, ['payments.export', 'analytics.view_financials']);
        const pay = await localPaymentsRepository(dir).read();
        if (exportType === 'payments-csv') {
          const cols = [
            { key: 'reference', label: 'Transaction ref' },
            { key: 'orderReference', label: 'Order ref' },
            { key: 'method', label: 'Method' },
            { key: 'status', label: 'Status' },
            { key: 'amount', label: 'Amount (TZS)' },
            { key: 'reconciliationStatus', label: 'Reconciliation' },
            { key: 'createdAt', label: 'Created at' },
          ];
          const txRows = pay.transactions.map(t => ({
            reference: t.reference,
            orderReference: t.orderReference,
            method: t.method,
            status: t.status,
            amount: t.amount,
            reconciliationStatus: t.reconciliationStatus,
            createdAt: t.createdAt,
          }));
          return new Response(`${bom}${serializeFormulaSafeCsv(cols, txRows)}`, {
            headers: {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="jerseytz-payments-${today}.csv"`,
            },
          });
        }
        const cols = [
          { key: 'reference', label: 'Refund ref' },
          { key: 'orderReference', label: 'Order ref' },
          { key: 'method', label: 'Method' },
          { key: 'reason', label: 'Reason' },
          { key: 'status', label: 'Status' },
          { key: 'amount', label: 'Amount (TZS)' },
          { key: 'createdAt', label: 'Requested at' },
        ];
        const rfdRows = pay.refunds.map(r => ({
          reference: r.reference,
          orderReference: r.orderReference,
          method: r.method,
          reason: r.reason,
          status: r.status,
          amount: r.amount,
          createdAt: r.createdAt,
        }));
        return new Response(`${bom}${serializeFormulaSafeCsv(cols, rfdRows)}`, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="jerseytz-refunds-${today}.csv"`,
          },
        });
      }

      throw new SettingsError('Unsupported export dataset.', 400);
    }

    ensurePerm(ctx.permissionsSet, ['settings.read', 'staff.read', 'roles.read', 'audit_logs.read']);
    return Response.json({ settings: ctx.settings, activeStaff: ctx.access });
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof SettingsError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to read settings.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!isAdminPreviewEnabled()) {
    return new Response('Not Found', { status: 404 });
  }
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const ctx = await resolveActiveStaffContext();
    const raw = await request.text();
    if (raw.length > 200_000) return Response.json({ error: 'Payload too large.' }, { status: 413 });
    const body = JSON.parse(raw) as { action?: string; revision?: number; payload?: Record<string, unknown> };

    // Development-only role preview switcher (strictly gated behind NODE_ENV === 'development')
    if (body.action === 'dev-switch-role') {
      if (process.env.NODE_ENV !== 'development') {
        return Response.json({ error: 'Role preview switching is disabled outside development.' }, { status: 403 });
      }
      const nextStaffId = String(body.payload?.staffId ?? '').trim();
      const target = ctx.settings.staff.find(s => s.id === nextStaffId && s.status === 'active');
      if (!target) {
        return Response.json({ error: 'Select an active preview staff account.' }, { status: 400 });
      }
      const cookieStore = await cookies();
      cookieStore.set(DEV_ROLE_PREVIEW_COOKIE, target.id, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      });
      return Response.json({ ok: true, staffId: target.id });
    }

    const dir = catalogueDirectory(process.cwd());
    const repo = localSettingsRepository(dir);
    const catalogue = await localRepository(dir).read();
    const invRepo = localInventoryRepository(dir);
    const invState = await invRepo.read(catalogue);
    const validLocIds = invState.locations.map(l => l.id);

    // Location creation / deletion integrates directly with InventoryRepository + Staff/Shipment dependency guard!
    if (body.action === 'location-save') {
      ensurePerm(ctx.permissionsSet, ['settings.manage']);
      const locInput = body.payload?.location as Parameters<typeof saveLocation>[1];
      const capInput = body.payload?.capability as Parameters<typeof updateLocationCapability>[2] | undefined;

      const invRes = await invRepo.mutate(invState.revision, catalogue, st => saveLocation(st, locInput));
      const savedLoc = invRes.inventory.locations.find(
        l => l.id === locInput.id || l.code.toLowerCase() === String(locInput.code ?? '').trim().toLowerCase(),
      );
      if (savedLoc && capInput) {
        const res = await repo.mutate(Number(body.revision ?? ctx.settings.revision), st => ({
          state: updateLocationCapability(st, ctx.actor, { ...capInput, locationId: savedLoc.id }),
        }));
        return Response.json({ settings: res.settings, inventory: invRes.inventory });
      }
      return Response.json({ settings: ctx.settings, inventory: invRes.inventory });
    }

    if (body.action === 'location-delete') {
      ensurePerm(ctx.permissionsSet, ['settings.manage']);
      const locationId = String(body.payload?.locationId ?? '');
      const assignedStaff = ctx.settings.staff.filter(
        s => s.status !== 'archived' && (s.primaryLocationId === locationId || s.assignedLocationIds.includes(locationId)),
      );
      if (assignedStaff.length > 0) {
        throw new SettingsError(
          `Cannot delete location while assigned to ${assignedStaff.length} active/suspended staff member(s). Reassign staff first.`,
          409,
        );
      }
      const ordersState = await localOrdersRepository(dir).read();
      if (ordersState.orders.some(o => o.items.some(i => i.locationId === locationId))) {
        throw new SettingsError('Cannot delete location referenced by historical or open orders. Deactivate the location instead.', 409);
      }
      const invRes = await invRepo.mutate(invState.revision, catalogue, st => deleteLocation(st, locationId));
      return Response.json({ settings: ctx.settings, inventory: invRes.inventory });
    }

    const revision = Number(body.revision ?? ctx.settings.revision);
    const result = await repo.mutate(revision, state => {
      switch (body.action) {
        // Roles
        case 'save-role': {
          ensurePerm(ctx.permissionsSet, ['roles.manage']);
          const saved = saveRole(state, ctx.actor, body.payload as Parameters<typeof saveRole>[2]);
          return { state: saved.state, meta: { role: saved.role } };
        }
        case 'duplicate-role': {
          ensurePerm(ctx.permissionsSet, ['roles.manage']);
          const dup = duplicateRole(state, ctx.actor, String(body.payload?.roleId ?? ''), body.payload?.name as string | undefined);
          return { state: dup.state, meta: { role: dup.role } };
        }
        case 'delete-or-archive-role': {
          ensurePerm(ctx.permissionsSet, ['roles.manage']);
          const mode = body.payload?.mode === 'delete' ? 'delete' : 'archive';
          return { state: deleteOrArchiveRole(state, ctx.actor, String(body.payload?.roleId ?? ''), mode) };
        }

        // Invitations & Staff
        case 'invite-staff': {
          ensurePerm(ctx.permissionsSet, ['staff.invite']);
          const created = createStaffInvitation(state, ctx.actor, body.payload as Parameters<typeof createStaffInvitation>[2], validLocIds);
          return { state: created.state, meta: { invitation: created.invitation } };
        }
        case 'resend-invitation': {
          ensurePerm(ctx.permissionsSet, ['staff.invite']);
          const resent = resendStaffInvitation(state, ctx.actor, String(body.payload?.invitationId ?? ''));
          return { state: resent.state, meta: { invitation: resent.invitation } };
        }
        case 'revoke-invitation': {
          ensurePerm(ctx.permissionsSet, ['staff.invite']);
          const rev = revokeStaffInvitation(state, ctx.actor, String(body.payload?.invitationId ?? ''), String(body.payload?.reason ?? 'Revoked'));
          return { state: rev.state, meta: { invitation: rev.invitation } };
        }
        case 'accept-invitation-preview': {
          ensurePerm(ctx.permissionsSet, ['staff.invite', 'staff.update']);
          const acc = acceptPreviewInvitationAsStaff(state, ctx.actor, String(body.payload?.invitationId ?? ''));
          return { state: acc.state, meta: { member: acc.member } };
        }
        case 'update-staff': {
          ensurePerm(ctx.permissionsSet, ['staff.update']);
          const upd = updateStaffMember(state, ctx.actor, body.payload as Parameters<typeof updateStaffMember>[2], validLocIds);
          return { state: upd.state, meta: { member: upd.member } };
        }
        case 'staff-status': {
          ensurePerm(ctx.permissionsSet, ['staff.suspend']);
          const st = setStaffAccountStatus(
            state,
            ctx.actor,
            String(body.payload?.staffId ?? ''),
            body.payload?.status as Parameters<typeof setStaffAccountStatus>[3],
            String(body.payload?.reason ?? ''),
          );
          return { state: st.state, meta: { member: st.member } };
        }

        // Personal Profile (always allowed for the active staff member on their own profile!)
        case 'update-personal-profile': {
          const prof = updatePersonalProfile(state, ctx.member.id, body.payload as Parameters<typeof updatePersonalProfile>[2]);
          return { state: prof.state, meta: { member: prof.member } };
        }

        // Store Settings
        case 'save-general': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateGeneralSettings(state, ctx.actor, body.payload as Parameters<typeof updateGeneralSettings>[2]) };
        }
        case 'save-business': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateBusinessInformation(state, ctx.actor, body.payload as Parameters<typeof updateBusinessInformation>[2]) };
        }
        case 'save-localization': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateLocalizationSettings(state, ctx.actor, body.payload as Parameters<typeof updateLocalizationSettings>[2]) };
        }
        case 'save-taxes': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateTaxSettings(state, ctx.actor, body.payload as Parameters<typeof updateTaxSettings>[2]) };
        }
        case 'save-orders': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateOrderSettings(state, ctx.actor, body.payload as Parameters<typeof updateOrderSettings>[2]) };
        }
        case 'save-checkout': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateCheckoutSettings(state, ctx.actor, body.payload as Parameters<typeof updateCheckoutSettings>[2]) };
        }
        case 'save-customers': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateCustomerSettings(state, ctx.actor, body.payload as Parameters<typeof updateCustomerSettings>[2]) };
        }
        case 'save-personalization': {
          ensurePerm(ctx.permissionsSet, ['personalization.manage_settings', 'settings.manage']);
          return { state: updatePersonalizationSettings(state, ctx.actor, body.payload as Parameters<typeof updatePersonalizationSettings>[2]) };
        }
        case 'save-notifications': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateNotificationPreferences(state, ctx.actor, body.payload?.preferences as Parameters<typeof updateNotificationPreferences>[2]) };
        }
        case 'mark-notifications-read': {
          const ids = Array.isArray(body.payload?.ids) ? body.payload.ids.map(String) : [];
          return { state: markNotificationsRead(state, ids) };
        }
        case 'save-integration': {
          ensurePerm(ctx.permissionsSet, ['integrations.manage']);
          return { state: updateIntegrationConfig(state, ctx.actor, body.payload as Parameters<typeof updateIntegrationConfig>[2]) };
        }
        case 'save-security': {
          ensurePerm(ctx.permissionsSet, ['security.manage']);
          return { state: updateSecurityPolicies(state, ctx.actor, body.payload as Parameters<typeof updateSecurityPolicies>[2]) };
        }
        case 'save-features': {
          ensurePerm(ctx.permissionsSet, ['settings.manage']);
          return { state: updateFeatureConfiguration(state, ctx.actor, body.payload as Parameters<typeof updateFeatureConfiguration>[2]) };
        }
        case 'save-maintenance': {
          ensurePerm(ctx.permissionsSet, ['maintenance.manage']);
          return { state: updateMaintenanceConfiguration(state, ctx.actor, body.payload as Parameters<typeof updateMaintenanceConfiguration>[2]) };
        }
        case 'save-retention': {
          ensurePerm(ctx.permissionsSet, ['data.delete', 'settings.manage']);
          return { state: updateDataRetention(state, ctx.actor, body.payload as Parameters<typeof updateDataRetention>[2]) };
        }
        default:
          throw new SettingsError('Unsupported settings action.', 400);
      }
    });

    // Authoritative sync: when General Store Settings change, mirror public branding/contact into StorefrontCmsState.settings
    // so Storefront CMS and General Settings never diverge!
    if (body.action === 'save-general') {
      const cmsRepo = localStorefrontRepository(dir);
      const cms = await cmsRepo.read();
      const g = result.settings.general;
      await cmsRepo.mutate(cms.revision, st => ({
        state: saveStorefrontSettings(st, {
          ...st.settings,
          storeName: g.storeDisplayName,
          logoPrimary: g.logoPrimary,
          logoAccent: g.logoAccent,
          faviconKey: g.faviconKey,
          contactEmail: g.contactEmail,
          contactPhone: g.contactPhone,
          whatsappPhone: g.whatsappPhone,
          defaultSocialImage: g.defaultSocialImage,
        }),
      })).catch(() => undefined);
    }

    // Sync pickupEnabled when Checkout / Feature settings change
    if (body.action === 'save-checkout' || body.action === 'save-features') {
      const delRepo = localDeliveryRepository(dir);
      const delState = await delRepo.read();
      await delRepo.mutate(delState.revision, st => {
        const next = structuredClone(st);
        next.settings.pickupEnabled = result.settings.features.customerPickup && result.settings.checkout.customerPickupEnabled;
        return { state: next };
      }).catch(() => undefined);

      const payRepo = localPaymentsRepository(dir);
      const payState = await payRepo.read();
      await payRepo.mutate(payState.revision, catalogue, (payments, orders) => {
        const next = structuredClone(payments);
        next.settings.cod.enabled = result.settings.features.cashOnDelivery;
        return { payments: next, orders };
      }).catch(() => undefined);
    }

    return Response.json(result);
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof SettingsError || error instanceof InventoryError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to save settings changes.' }, { status: 500 });
  }
}
