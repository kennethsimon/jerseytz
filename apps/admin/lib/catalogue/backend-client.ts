'use client';

import type { components } from '@jerseytz/api-client/schema';
import { callStaffApi } from '../auth/browser-client';
import type { Catalogue, ManagedProduct, Module } from './model';

type GeneratedProductInput = components['schemas']['CreateOrUpdateProductDto'];
type VariantInput = NonNullable<GeneratedProductInput['variants']>[number];
type ProductInput = Omit<
  GeneratedProductInput,
  'compareAtPrice' | 'cost' | 'teamId' | 'brandId' | 'variants'
> & {
  compareAtPrice?: number | null;
  cost?: number | null;
  teamId?: string | null;
  brandId?: string | null;
  variants?: (Omit<
    VariantInput,
    'price' | 'threshold' | 'cost' | 'compareAtPrice' | 'weightGrams'
  > & {
    price?: number | null;
    threshold?: number | null;
    cost?: number | null;
    compareAtPrice?: number | null;
    weightGrams?: number | null;
  })[];
};
type UploadInput = components['schemas']['InitiateMediaUploadDto'];

function variantOptions(variant: ManagedProduct['variants'][number]) {
  const {
    editionCode,
    reorderQuantity,
    stockPolicy,
    personalizationEligible,
    compareAtPrice,
    cost,
    weightGrams,
  } = variant as ManagedProduct['variants'][number] & NonNullable<ProductInput['variants']>[number];
  return {
    editionCode,
    reorderQuantity,
    stockPolicy,
    personalizationEligible,
    compareAtPrice,
    cost,
    weightGrams,
  };
}

function productInput(product: ManagedProduct, previous?: ManagedProduct): ProductInput {
  const {
    id,
    name,
    slug,
    type,
    category,
    jerseyType,
    season,
    edition,
    status,
    visible,
    featured,
    price,
    compareAtPrice,
    cost,
    teamId,
    brandId,
    fit,
    material,
    care,
    media,
    variants,
    personalization,
    tags,
    seoTitle,
    seoDescription,
    description,
    shortDescription,
    aliases,
  } = product;
  return {
    id,
    name,
    slug,
    type,
    category,
    jerseyType,
    season,
    edition,
    status,
    visible,
    featured: featured ?? false,
    price,
    compareAtPrice,
    ...(cost !== null || previous?.cost != null ? { cost } : {}),
    teamId: teamId || null,
    brandId: brandId || null,
    fit,
    material,
    care,
    ...(JSON.stringify(media) === JSON.stringify(previous?.media) ? {} : { media }),
    ...(JSON.stringify(variants) === JSON.stringify(previous?.variants)
      ? {}
      : {
          variants: variants.map(variant => ({
            id: variant.id,
            size: variant.size,
            sku: variant.sku,
            barcode: variant.barcode,
            price: variant.price,
            threshold: variant.threshold,
            active: variant.active,
            tracked: variant.tracked,
            ...variantOptions(variant),
          })),
        }),
    ...(JSON.stringify(personalization) === JSON.stringify(previous?.personalization)
      ? {}
      : { personalization }),
    tags,
    seoTitle,
    seoDescription,
    description,
    shortDescription,
    aliases,
  };
}

export async function saveBackendCatalogue(
  current: Catalogue,
  next: Catalogue,
): Promise<Catalogue> {
  let applied = 0;
  try {
    // Create or update products before persisting collection membership references.
    const groups: Module[] = ['products', 'teams', 'leagues', 'brands', 'collections'];
    for (const group of groups) {
      const old = new Map(current[group].map(row => [row.id, row]));
      for (const row of next[group]) {
        const before = old.get(row.id);
        old.delete(row.id);
        if (JSON.stringify(row) === JSON.stringify(before)) continue;
        const body =
          'variants' in row
            ? productInput(row, before && 'variants' in before ? before : undefined)
            : Object.fromEntries(
                Object.entries({
                  ...row,
                  ...('image' in row || (before && 'image' in before)
                    ? { image: row.image ?? null }
                    : {}),
                }).filter(
                  ([key]) =>
                    !['updatedAt', 'teamCount', 'productCount', 'resolvedProductIds'].includes(key),
                ),
              );
        if (before) Reflect.deleteProperty(body, 'id');
        const result = await callStaffApi(
          '/admin/' + group + (before ? '/' + encodeURIComponent(row.id) : ''),
          {
            method: before ? 'PATCH' : 'POST',
            body,
          },
        );
        if (!result.ok) throw new Error(result.errorMessage);
        applied++;
      }
      for (const id of old.keys()) {
        const result = await callStaffApi('/admin/' + group + '/' + encodeURIComponent(id), {
          method: 'DELETE',
        });
        if (!result.ok) throw new Error(result.errorMessage);
        applied++;
      }
    }
    const result = await callStaffApi<Catalogue>('/admin/catalogue/workspace');
    if (!result.ok || !result.data)
      throw new Error(result.errorMessage || 'Could not reload the catalogue.');
    return result.data;
  } catch (error) {
    if (!applied) throw error;
    throw new Error(
      `${applied} catalogue change(s) were saved before a later step failed. Reload before retrying. ${error instanceof Error ? error.message : ''}`,
    );
  }
}

export async function uploadCatalogueImage(
  image: File,
  options?: { altText?: string; category?: UploadInput['category'] },
) {
  const intent: UploadInput = {
    filename: image.name,
    contentType: image.type as UploadInput['contentType'],
    byteSize: image.size,
    category: options?.category ?? 'products',
    altText: options?.altText,
  };
  const grant = await callStaffApi<{
    uploadId: string;
    uploadUrl: string;
    headers: Record<string, string>;
  }>('/admin/media/uploads', {
    method: 'POST',
    body: intent,
  });
  if (!grant.ok || !grant.data)
    throw new Error(grant.errorMessage || 'Could not authorize this upload.');
  const target = new URL(grant.data.uploadUrl);
  const local =
    target.pathname.startsWith('/api/v1/media/uploads/') &&
    ['127.0.0.1', 'localhost'].includes(target.hostname);
  const stored = await fetch(local ? target.pathname + target.search : target.href, {
    method: 'PUT',
    body: image,
    headers: grant.data.headers,
    credentials: 'omit',
  });
  if (!stored.ok) throw new Error('Image transfer failed. Try the upload again.');
  const result = await callStaffApi<{ key: string; status: string }>(
    `/admin/media/uploads/${grant.data.uploadId}/complete`,
    {
      method: 'POST',
      body: { awaitProcessing: true },
    },
  );
  if (!result.ok || result.data?.status !== 'ready')
    throw new Error(result.errorMessage || 'Image processing did not finish.');
  return result.data.key;
}
