import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { CatalogueWorkspace } from '../../../../../components/catalogue/Workspace';
import {
  adminRepository,
  readBackendCatalogue,
  localAssets,
  storefrontOrigin,
} from '../../../../../lib/catalogue/server';
import { modules, moduleTitles, type Module } from '../../../../../lib/catalogue/model';

type Props = { params: Promise<{ module: string; entry?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { module } = await params;
  return { title: moduleTitles[module as Module] ?? 'Catalogue' };
}

async function Records({ area, entry }: { area: Module; entry?: string }) {
  const backend = await readBackendCatalogue();
  const data = backend ?? (await adminRepository().read());
  const assets = backend ? [] : await localAssets();
  if (entry && entry !== 'new' && !data[area].some(row => row.id === entry)) notFound();
  return (
    <CatalogueWorkspace
      key={area + ':' + (entry ?? '')}
      area={area}
      entry={entry}
      backend={!!backend}
      initial={data}
      assets={assets}
      storefront={storefrontOrigin().replace(/\/$/, '')}
    />
  );
}

export default async function CatalogueRoute({ params }: Props) {
  const { module, entry } = await params;
  if (!modules.includes(module as Module) || (entry?.length ?? 0) > 1) notFound();
  const area = module as Module;
  // Resolve record existence before streaming so invalid record URLs return 404.
  if (entry?.[0] && entry[0] !== 'new') return <Records area={area} entry={entry[0]} />;
  return (
    <Suspense
      fallback={
        <section className="admin-panel admin-empty" role="status">
          <h1>{moduleTitles[area]}</h1>
          <p>Loading catalogue records…</p>
        </section>
      }
    >
      <Records area={area} entry={entry?.[0]} />
    </Suspense>
  );
}
