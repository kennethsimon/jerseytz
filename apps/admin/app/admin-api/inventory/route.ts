import {
  apiInventoryWorkspace,
  InventoryApiError,
  mutateApiInventory,
} from '../../../lib/inventory/backend';
import { readBackendStaffAuthStage } from '../../../lib/settings/server';
import type { GranularPermission } from '@jerseytz/contracts';
import { authorizeStaffApi, isSameOriginRequest } from '../../../lib/api-guard';
import { CatalogueError } from '../../../lib/catalogue/repository';
import { boundedBody } from '../../../lib/catalogue/request';
import {
  applyAdjustment,
  applyBulkConfig,
  applyTransfer,
  completeStockCount,
  createStockCount,
  deleteLocation,
  InventoryError,
  saveLocation,
  updateInventorySettings,
  updateStockCount,
} from '../../../lib/inventory/operations';
import { adminInventoryRepository } from '../../../lib/inventory/server';

const ACTION_PERMISSIONS: Record<string, readonly GranularPermission[]> = {
  adjust: ['inventory.adjust', 'inventory.receive'],
  transfer: ['inventory.transfer'],
  'bulk-config': ['inventory.adjust'],
  'csv-import': ['inventory.adjust', 'inventory.receive'],
  'count-create': ['inventory.count'],
  'count-update': ['inventory.count'],
  'count-complete': ['inventory.count', 'inventory.approve_adjustment'],
  'count-cancel': ['inventory.count'],
  'location-save': ['settings.manage'],
  'location-delete': ['settings.manage'],
  'settings-save': ['settings.manage'],
};

export async function GET() {
  const auth = await readBackendStaffAuthStage();
  if (auth.stage === 'full') {
    try {
      return Response.json(await apiInventoryWorkspace(auth));
    } catch (error) {
      return Response.json(
        { error: error instanceof InventoryApiError ? error.message : 'Inventory is unavailable.' },
        { status: error instanceof InventoryApiError ? error.status : 503 },
      );
    }
  }
  const guard = await authorizeStaffApi(['inventory.read']);
  if (!guard.ok) return guard.response;

  const { catalogue: catRepo, inventory: invRepo } = adminInventoryRepository('inventory:read');
  const catalogue = await catRepo.read();
  const inventory = await invRepo.read(catalogue);
  return Response.json({ inventory, catalogue });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin || !isSameOriginRequest(request)) {
    return Response.json(
      { error: 'This write must originate from the admin app.' },
      { status: 403 },
    );
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({ error: 'Expected JSON payload.' }, { status: 415 });
  }

  try {
    const raw = await boundedBody(request, 8 * 1024 * 1024);
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      throw new InventoryError('Invalid JSON payload.');
    }
    if (!body || typeof body.revision !== 'number' || typeof body.action !== 'string') {
      throw new InventoryError('Missing inventory revision or action.');
    }

    const auth = await readBackendStaffAuthStage();
    if (auth.stage === 'full')
      return Response.json(await mutateApiInventory(auth, origin, body.action, body.payload ?? {}));
    const perms = ACTION_PERMISSIONS[body.action];
    if (!perms) {
      throw new InventoryError(`Unsupported inventory action: ${body.action}`);
    }

    const locationIds: (string | undefined)[] = [
      body.payload?.locationId,
      body.payload?.fromLocationId,
      body.payload?.toLocationId,
      ...(Array.isArray(body.payload?.groups)
        ? body.payload.groups.map((g: { locationId?: string }) => g?.locationId)
        : []),
    ];

    const guard = await authorizeStaffApi(perms, { locationIds });
    if (!guard.ok) return guard.response;

    const { catalogue: catRepo, inventory: invRepo } = adminInventoryRepository('inventory:write');
    const catalogue = await catRepo.read();
    let createdCountId: string | undefined;

    const result = await invRepo.mutate(
      body.revision,
      catalogue,
      current => {
        switch (body.action) {
          case 'adjust':
            return applyAdjustment(current, catalogue, body.payload);
          case 'transfer':
            return applyTransfer(current, catalogue, body.payload);
          case 'bulk-config':
            return applyBulkConfig(current, catalogue, body.payload);
          case 'csv-import': {
            let state = current;
            const entries = body.payload?.groups as
              | { locationId: string; lines: { variantId: string; quantity: number }[] }[]
              | undefined;
            if (!Array.isArray(entries) || !entries.length) {
              throw new InventoryError('No valid CSV rows to import.');
            }
            for (const group of entries) {
              state = applyAdjustment(state, catalogue, {
                locationId: group.locationId,
                type: 'set',
                reason: 'correction',
                externalRef: body.payload?.reference || 'CSV-IMPORT',
                notes: body.payload?.notes || 'Imported via CSV',
                lines: group.lines,
              });
            }
            return state;
          }
          case 'count-create': {
            const { state, count } = createStockCount(current, catalogue, body.payload);
            createdCountId = count.id;
            return state;
          }
          case 'count-update':
            return updateStockCount(current, body.payload.countId, body.payload.patch);
          case 'count-complete':
            return completeStockCount(current, catalogue, body.payload.countId, {
              acknowledgeConflicts: !!body.payload.acknowledgeConflicts,
              idempotencyKey: body.payload.idempotencyKey,
            });
          case 'count-cancel':
            return updateStockCount(current, body.payload.countId, { status: 'cancelled' });
          case 'location-save':
            return saveLocation(current, body.payload);
          case 'location-delete':
            return deleteLocation(current, body.payload.locationId);
          case 'settings-save':
            return updateInventorySettings(current, body.payload);
          default:
            throw new InventoryError(`Unsupported inventory action: ${body.action}`);
        }
      },
      {
        syncCatalogue: ![
          'location-save',
          'location-delete',
          'count-create',
          'count-update',
          'count-cancel',
          'settings-save',
        ].includes(body.action),
      },
    );

    return Response.json({ ...result, ...(createdCountId ? { createdCountId } : {}) });
  } catch (error) {
    if (error instanceof InventoryApiError)
      return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof InventoryError) {
      return Response.json(
        { error: error.message, ...(error.conflicts ? { conflicts: error.conflicts } : {}) },
        { status: error.status },
      );
    }
    if (error instanceof CatalogueError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return Response.json(
      { error: 'The local inventory repository could not save your changes.' },
      { status: 500 },
    );
  }
}
