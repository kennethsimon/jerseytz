import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { connection } from 'next/server';
import { Catalogue } from '../../../components/shop/Catalogue';
import { readStoreCatalogue } from '../../../lib/local-catalogue';
import { resolveScope } from '../../../lib/shop';
import { editorialRoutes } from '../../../lib/storefront-config';
import '../../shop.css';

type Props = { params: Promise<{ segments?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const scope = resolveScope((await params).segments, await readStoreCatalogue());
  return scope ? { title: `${scope.metaTitle || scope.title} | JerseyTZ`, description: scope.metaDescription || scope.description, alternates: { canonical: scope.path } } : {};
}

export default async function ShopPage({ params, searchParams }: Props) {
  const scope = resolveScope((await params).segments, await readStoreCatalogue());
  if (!scope) notFound();
  if (Object.values(editorialRoutes).some(path => path === scope.path)) {
    const query = new URLSearchParams();
    for (const [key, values] of Object.entries(await searchParams)) {
      for (const value of Array.isArray(values) ? values : [values]) if (value !== undefined) query.append(key, value);
    }
    if (scope.path === editorialRoutes.collections && query.has('category', 'training')) permanentRedirect('/collections#training');
    permanentRedirect(scope.path + (query.size ? `?${query}` : ''));
  }
  await connection();
  return <Catalogue scope={scope} />;
}
