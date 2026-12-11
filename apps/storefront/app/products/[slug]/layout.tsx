import type { ReactNode } from 'react';
import { readProductRoute } from './product-route';

export default async function ProductLayout({ children, params }: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  // Resolve redirects and HTTP 404s before the product loading boundary can stream.
  await readProductRoute((await params).slug);
  return children;
}
