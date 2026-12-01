import { authorizeStaffApi } from '../../../lib/api-guard';
import type { Catalogue } from '../../../lib/catalogue/model';
import { CatalogueError, catalogueDirectory } from '../../../lib/catalogue/repository';
import { boundedBody } from '../../../lib/catalogue/request';
import { adminRepository } from '../../../lib/catalogue/server';
import { hasVariantHistory } from '../../../lib/inventory/operations';
import { localInventoryRepository } from '../../../lib/inventory/repository';

export async function PUT(request: Request) {
  const guard = await authorizeStaffApi([
    'products.create',
    'products.update',
    'products.archive',
    'products.delete',
    'products.manage_pricing',
    'collections.manage',
    'teams.manage',
    'leagues.manage',
    'brands.manage',
  ]);
  if (!guard.ok) return guard.response;

  const repository = adminRepository('catalogue:write');
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'This write must originate from the admin app.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({ error: 'Expected catalogue JSON.' }, { status: 415 });
  }
  try {
    const raw = await boundedBody(request, 12 * 1024 * 1024);
    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      throw new CatalogueError('Invalid catalogue JSON.');
    }
    if (
      typeof input !== 'object' ||
      input === null ||
      typeof (input as { revision?: unknown }).revision !== 'number'
    ) {
      throw new CatalogueError('Missing catalogue revision.');
    }
    const { revision, data } = input as { revision: number; data?: Catalogue };
    const current = await repository.read();
    if (data && Array.isArray(data.products)) {
      if (data.products.length < current.products.length && !guard.ctx.permissionsSet.has('products.delete')) {
        return Response.json(
          { error: 'Insufficient permission: products.delete is required to delete products.' },
          { status: 403 },
        );
      }
      const nextVariantIds = new Set(
        data.products.flatMap(p => (Array.isArray(p.variants) ? p.variants.map(v => v.id) : [])),
      );
      const removed = current.products.flatMap(p => p.variants).filter(v => !nextVariantIds.has(v.id));
      if (removed.length) {
        const inventory = await localInventoryRepository(catalogueDirectory(process.cwd())).read(
          current,
        );
        const protectedVariant = removed.find(v => hasVariantHistory(inventory, v.id));
        if (protectedVariant) {
          throw new CatalogueError(
            `Variant ${protectedVariant.sku} has inventory stock or movement history and cannot be deleted. Deactivate or archive it instead.`,
          );
        }
      }
    }
    return Response.json(await repository.save(revision, data));
  } catch (error) {
    if (error instanceof CatalogueError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return Response.json({ error: 'The local repository could not save your changes.' }, { status: 500 });
  }
}
