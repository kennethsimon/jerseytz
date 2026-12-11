import type { ReactNode } from 'react';
import { CatalogueWorkspace } from '../../components/shop/CatalogueWorkspace';
import '../shop.css';

export default function ShopLayout({ children }: { children: ReactNode }) {
  return <CatalogueWorkspace>{children}</CatalogueWorkspace>;
}
