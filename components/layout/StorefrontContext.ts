'use client';

import { createContext, useContext } from 'react';

export const StorefrontContext = createContext<{
  images: ReadonlySet<string>;
  saved: readonly string[];
  toggleSaved: (id: string) => void;
} | null>(null);

export function useStorefront() {
  const storefront = useContext(StorefrontContext);
  if (!storefront) throw new Error('Storefront components require StorefrontShell');
  return storefront;
}
