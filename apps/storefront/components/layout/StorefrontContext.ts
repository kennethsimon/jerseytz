'use client';

import type { PublishedCatalogue } from '@jerseytz/contracts';
import type { Product } from '../../lib/catalogue';
import type { PublicStorefrontCms } from '../../lib/local-cms';
import { createContext, useContext } from 'react';

export const StorefrontContext = createContext<{
  catalogue?: PublishedCatalogue;
  liveCatalogue: boolean;
  cms?: PublicStorefrontCms;
  products: Product[];
  images: ReadonlySet<string>;
  saved: readonly string[];
  wishlistReady: boolean;
  saveProduct: (id: string) => boolean;
  toggleSaved: (id: string) => void;
} | null>(null);

export function useStorefront() {
  const storefront = useContext(StorefrontContext);
  if (!storefront) throw new Error('Storefront components require StorefrontShell');
  return storefront;
}
