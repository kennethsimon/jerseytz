'use client';

import { useState } from 'react';
import { BackendCatalogueContext } from './catalogue-context';
import { useRouter } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import {
  freshProduct,
  isPublished,
  moduleTitles,
  slugify,
  type Catalogue,
  type ManagedProduct,
  type Module,
  type Status,
} from '../../lib/catalogue/model';
import { deletionReason } from '../../lib/catalogue/validate';
import { saveBackendCatalogue } from '../../lib/catalogue/backend-client';
import { ConfirmDialog, PageHeading, useUnsavedChanges } from './Controls';
import { CatalogListing } from './Listing';
import { ProductEditor } from './ProductEditor';
import { EntityEditor, freshEntity, type EditableEntity } from './EntityEditor';

export type RecordValue = ManagedProduct | EditableEntity;
export type RequestSave = (next: Catalogue, feedback: string) => Promise<boolean>;

export function editPath(module: Module, id?: string) {
  return `/admin/${module}${id ? '/' + id : ''}`;
}

export function duplicateProduct(product: ManagedProduct, data: Catalogue): ManagedProduct {
  const unique = uniqueCopy(
    product.slug,
    data.products.flatMap(item => [item.slug, ...item.aliases]),
  );
  return {
    ...structuredClone(product),
    id: crypto.randomUUID(),
    name: product.name + ' (copy)',
    slug: unique,
    status: 'draft',
    aliases: [],
    createdAt: null,
    updatedAt: null,
    featured: false,
    variants: product.variants.map(variant => ({
      ...variant,
      id: crypto.randomUUID(),
      sku: `${unique.toUpperCase()}-${variant.size}`,
      tracked: false,
      quantity: null,
    })),
  };
}

function uniqueCopy(slug: string, taken: string[]) {
  let candidate = slugify(slug).slice(0, 80) + '-copy';
  for (let index = 2; taken.includes(candidate); index++)
    candidate = slugify(slug).slice(0, 80) + '-copy-' + index;
  return candidate;
}

export function duplicateRecord(module: Module, row: RecordValue, data: Catalogue): RecordValue {
  if (module === 'products') return duplicateProduct(row as ManagedProduct, data);
  const record = row as EditableEntity;
  return {
    ...structuredClone(record),
    id: crypto.randomUUID(),
    name: record.name + ' (copy)',
    slug: uniqueCopy(
      record.slug,
      data[module].map(record => record.slug),
    ),
    status: 'draft',
    updatedAt: null,
    ...('conditions' in record ? { landing: undefined, comingSoon: false } : {}),
  };
}

export function catalogUpdate(data: Catalogue, module: Module, records: RecordValue[]): Catalogue {
  return { ...data, [module]: records };
}

export function CatalogueWorkspace({
  area,
  entry,
  initial,
  assets,
  storefront,
  backend,
}: {
  area: Module;
  entry?: string;
  initial: Catalogue;
  assets: string[];
  storefront: string;
  backend: boolean;
}) {
  const [data, setData] = useState(initial);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function persist(next: Catalogue, feedback: string) {
    if (pending) return false;
    setPending(true);
    setNotice(undefined);
    try {
      if (backend) {
        setData(await saveBackendCatalogue(data, next));
        setNotice({ text: feedback });
        return true;
      }
      const response = await fetch('/admin-api/catalogue', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: data.revision, data: next }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The catalogue could not be saved.');
      setData(result);
      setNotice({ text: feedback });
      return true;
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'Save failed.', error: true });
      return false;
    } finally {
      setPending(false);
    }
  }

  const current = entry && entry !== 'new' ? data[area].find(item => item.id === entry) : undefined;
  const message = notice && (
    <div
      className={`catalog-feedback ${notice.error ? 'catalog-alert' : ''}`}
      role={notice.error ? 'alert' : 'status'}
    >
      {notice.text}
    </div>
  );
  const afterSave = () => router.refresh();
  return (
    <BackendCatalogueContext.Provider value={backend}>
      {entry ? (
        <RecordForm
          key={area + ':' + entry}
          area={area}
          entry={entry}
          current={current}
          data={data}
          assets={assets}
          storefront={storefront}
          feedback={message}
          pending={pending}
          save={persist}
          afterSave={afterSave}
        />
      ) : (
        <CatalogListing
          area={area}
          data={data}
          assets={assets}
          storefront={storefront}
          feedback={message}
          pending={pending}
          save={persist}
        />
      )}
    </BackendCatalogueContext.Provider>
  );
}

function RecordForm({
  area,
  entry,
  current,
  data,
  assets,
  storefront,
  feedback,
  pending,
  save,
  afterSave,
}: {
  area: Module;
  entry: string;
  current?: RecordValue;
  data: Catalogue;
  assets: string[];
  storefront: string;
  feedback: React.ReactNode;
  pending: boolean;
  save: RequestSave;
  afterSave: () => void;
}) {
  const [record, setRecord] = useState<RecordValue>(
    () => current ?? (area === 'products' ? freshProduct('') : freshEntity(area, '')),
  );
  const [baseline, setBaseline] = useState(record);
  const [confirm, setConfirm] = useState<'discard' | 'archive' | 'delete' | 'duplicate'>();
  const [localError, setLocalError] = useState('');
  const [isExisting, setExisting] = useState(entry !== 'new');
  const router = useRouter();
  const [assignments, setAssignments] = useState(() =>
    data.collections
      .filter(
        collection =>
          collection.type === 'manual' && !!current && collection.productIds.includes(current.id),
      )
      .map(collection => collection.id),
  );
  const [savedAssignments, setSavedAssignments] = useState(assignments);
  const dirty =
    JSON.stringify(record) !== JSON.stringify(baseline) ||
    JSON.stringify(assignments) !== JSON.stringify(savedAssignments);
  const allow = useUnsavedChanges(dirty);
  const isProduct = area === 'products';
  const single = {
    products: 'product',
    collections: 'collection',
    teams: 'team',
    leagues: 'league',
    brands: 'brand',
  }[area];
  const publicUrl =
    isProduct && current && isPublished(current as ManagedProduct)
      ? '/products/' + current.slug
      : area === 'collections' &&
          current?.status === 'active' &&
          (current as Extract<EditableEntity, { conditions: unknown }>).visible
        ? ((current as Extract<EditableEntity, { conditions: unknown }>).landing ??
          '/shop/collection/' + current.slug)
        : undefined;

  async function submit(status?: Status) {
    const form = document.getElementById('catalog-record-form') as HTMLFormElement | null;
    if (!form?.reportValidity()) return;
    setLocalError('');
    const normalized = {
      ...record,
      name: record.name.trim(),
      slug: record.slug || slugify(record.name),
      ...(status ? { status } : {}),
    };
    const next = { ...normalized, id: record.id || crypto.randomUUID() };
    if (isProduct && current && current.slug !== next.slug) {
      const product = next as ManagedProduct;
      product.aliases = [
        ...new Set([...product.aliases.filter(slug => slug !== next.slug), current.slug]),
      ];
    }
    const records = data[area].some(item => item.id === next.id)
      ? data[area].map(item => (item.id === next.id ? next : item))
      : [...data[area], next];
    const proposal = catalogUpdate(data, area, records);
    if (isProduct)
      proposal.collections = proposal.collections.map(collection => {
        if (collection.type !== 'manual') return collection;
        const assigned = collection.productIds.includes(next.id);
        const selected = assignments.includes(collection.id);
        if (assigned === selected) return collection;
        return {
          ...collection,
          productIds: selected
            ? [...collection.productIds, next.id]
            : collection.productIds.filter(id => id !== next.id),
        };
      });
    if (
      await save(
        proposal,
        isExisting ? 'Changes saved.' : `${single[0].toUpperCase() + single.slice(1)} created.`,
      )
    ) {
      setRecord(next);
      setBaseline(next);
      setSavedAssignments(assignments);
      setExisting(true);
      if (entry === 'new') {
        allow.current = true;
        router.replace(editPath(area, next.id));
      } else afterSave();
    }
  }

  async function runAction() {
    if (confirm === 'discard') {
      allow.current = true;
      router.push(editPath(area));
      return;
    }
    if (!current) return;
    setLocalError('');
    if (confirm === 'delete') {
      const issue = deletionReason(data, area, current.id);
      if (issue) {
        setLocalError(issue);
        setConfirm(undefined);
        return;
      }
      if (
        await save(
          catalogUpdate(
            data,
            area,
            data[area].filter(item => item.id !== current.id),
          ),
          'Record deleted.',
        )
      ) {
        allow.current = true;
        router.push(editPath(area));
      }
    }
    if (confirm === 'duplicate') {
      const copy = duplicateRecord(area, current, data);
      if (await save(catalogUpdate(data, area, [...data[area], copy]), 'Draft copy created.')) {
        allow.current = true;
        router.push(editPath(area, copy.id));
      }
    }
    if (confirm === 'archive') {
      const archived = { ...current, status: 'archived' as const };
      if (
        await save(
          catalogUpdate(
            data,
            area,
            data[area].map(item => (item.id === current.id ? archived : item)),
          ),
          'Record archived.',
        )
      ) {
        setRecord(archived);
        setBaseline(archived);
      }
    }
    setConfirm(undefined);
  }

  return (
    <>
      <PageHeading
        title={
          isExisting ? (current?.name ?? record.name) : `${isProduct ? 'Add' : 'Create'} ${single}`
        }
        description={
          dirty
            ? 'Unsaved changes'
            : current?.updatedAt
              ? 'Updated ' +
                new Intl.DateTimeFormat('en-TZ', {
                  dateStyle: 'medium',
                  timeZone: 'Africa/Dar_es_Salaam',
                }).format(new Date(current.updatedAt))
              : undefined
        }
        back={{ href: editPath(area), label: moduleTitles[area] }}
        actions={
          <>
            {publicUrl && (
              <a
                className="catalog-button"
                href={storefront + publicUrl}
                target="_blank"
                rel="noreferrer"
              >
                Preview on storefront <ArrowUpRight size={15} />
              </a>
            )}
            <button
              className="catalog-button"
              type="button"
              disabled={pending}
              onClick={() => (dirty ? setConfirm('discard') : router.push(editPath(area)))}
            >
              Discard
            </button>
            {isProduct && !isExisting && (
              <button
                className="catalog-button"
                type="button"
                disabled={pending}
                onClick={() => void submit('draft')}
              >
                Save as draft
              </button>
            )}
            <button
              className="catalog-button catalog-primary"
              type="button"
              disabled={pending}
              onClick={() => void submit(isProduct && !isExisting ? 'active' : undefined)}
            >
              {pending ? 'Saving…' : isProduct && !isExisting ? 'Save and publish' : 'Save changes'}
            </button>
          </>
        }
      />
      {feedback}
      {localError && (
        <p className="catalog-feedback catalog-alert" role="alert">
          {localError}
        </p>
      )}
      <form
        id="catalog-record-form"
        onSubmit={event => {
          event.preventDefault();
          void submit(isProduct && !isExisting ? 'draft' : undefined);
        }}
      >
        {isProduct ? (
          <ProductEditor
            product={record as ManagedProduct}
            data={data}
            assets={assets}
            storefront={storefront}
            change={setRecord}
            assignments={assignments}
            assign={setAssignments}
          />
        ) : (
          <EntityEditor
            area={area}
            record={record as EditableEntity}
            data={data}
            assets={assets}
            storefront={storefront}
            change={setRecord}
          />
        )}
      </form>
      {current && (
        <div className="catalog-record-footer">
          <span>
            {'createdAt' in current && current.createdAt
              ? `Created ${new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(current.createdAt))}`
              : ''}
          </span>
          <div className="catalog-actions">
            <button
              type="button"
              className="catalog-button"
              onClick={() => setConfirm('duplicate')}
            >
              Duplicate
            </button>
            {current.status !== 'archived' && (
              <button
                type="button"
                className="catalog-button"
                onClick={() => setConfirm('archive')}
              >
                Archive
              </button>
            )}
            <button
              type="button"
              className="catalog-button catalog-text-danger"
              aria-label={`Delete ${single}`}
              onClick={() => setConfirm('delete')}
            >
              Delete
            </button>
          </div>
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          title={
            confirm === 'discard'
              ? 'Discard unsaved changes?'
              : `${confirm[0].toUpperCase() + confirm.slice(1)} this ${single}?`
          }
          danger={confirm !== 'duplicate'}
          action={confirm[0].toUpperCase() + confirm.slice(1)}
          cancel={() => setConfirm(undefined)}
          confirm={() => void runAction()}
          pending={pending}
        >
          <p>
            {confirm === 'discard'
              ? 'Your unsaved edits will be lost.'
              : confirm === 'delete'
                ? 'Deletion is permanent. Active records and records with catalogue dependencies must be resolved first.'
                : confirm === 'archive'
                  ? 'The saved record will be archived. Any unsaved edits will be discarded.'
                  : 'A draft copy will be created from the saved record.'}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
