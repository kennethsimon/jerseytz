'use client';

import { useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { editorialRoutes } from '../../lib/storefront-config';
import { resolveScope } from '../../lib/shop';
import { useStorefront } from '../layout/StorefrontContext';
import { Catalogue } from './Catalogue';

export function CatalogueWorkspace({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { catalogue } = useStorefront();
  const scope = useMemo(() => {
    const segments = pathname.split('/').filter(Boolean).slice(1);
    return resolveScope(segments, catalogue);
  }, [pathname, catalogue]);

  return <>
    {children}
    {scope && !Object.values(editorialRoutes).some(path => path === scope.path) &&
      <Catalogue scope={scope} />}
  </>;
}
