import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Catalogue } from '../../../components/shop/Catalogue';
import { resolveScope } from '../../../lib/shop';
import '../../shop.css';

type Props = { params: Promise<{ segments?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const scope = resolveScope((await params).segments);
  return scope ? { title: `${scope.title} | JerseyTZ`, description: scope.description, alternates: { canonical: scope.path } } : {};
}

export default async function ShopPage({ params }: Props) {
  const scope = resolveScope((await params).segments);
  if (!scope) notFound();
  await connection();
  return <Catalogue scope={scope} />;
}
