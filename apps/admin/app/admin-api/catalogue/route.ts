import { adminRepository } from '../../../lib/catalogue/server';
import { boundedBody } from '../../../lib/catalogue/request';
import { CatalogueError, catalogueDirectory } from '../../../lib/catalogue/repository';
import type { Catalogue } from '../../../lib/catalogue/model';
import { localInventoryRepository } from '../../../lib/inventory/repository';
import { hasVariantHistory } from '../../../lib/inventory/operations';

export async function PUT(request: Request) {
  const repository = adminRepository('catalogue:write');
  if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'This write must originate from the admin app.' }, { status: 403 });
  if (!request.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'Expected catalogue JSON.' }, { status: 415 });
  try {
    const raw = await boundedBody(request, 12 * 1024 * 1024);
    let input;
    try { input = JSON.parse(new TextDecoder().decode(raw)); } catch { throw new CatalogueError('Invalid catalogue JSON.'); }
    if (!input || typeof input.revision !== 'number') throw new CatalogueError('Missing catalogue revision.');
    const current = await repository.read();
    const nextData = input.data as Catalogue | undefined;
    if (nextData && Array.isArray(nextData.products)) {
      const nextVariantIds = new Set(nextData.products.flatMap(p => Array.isArray(p.variants) ? p.variants.map(v => v.id) : []));
      const removed = current.products.flatMap(p => p.variants).filter(v => !nextVariantIds.has(v.id));
      if (removed.length) {
        const inventory = await localInventoryRepository(catalogueDirectory(process.cwd())).read(current);
        const protectedVariant = removed.find(v => hasVariantHistory(inventory, v.id));
        if (protectedVariant) {
          throw new CatalogueError(`Variant ${protectedVariant.sku} has inventory stock or movement history and cannot be deleted. Deactivate or archive it instead.`);
        }
      }
    }
    return Response.json(await repository.save(input.revision, input.data));
  } catch (error) {
    if (error instanceof CatalogueError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: 'The local repository could not save your changes.' }, { status: 500 });
  }
}
