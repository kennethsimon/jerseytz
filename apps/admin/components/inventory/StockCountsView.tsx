'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Search } from 'lucide-react';
import { categories } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import {
  listVariantInventory,
  stockCountStatuses,
  summarizeInventory,
  type InventoryState,
  type StockCount,
  type StockCountLine,
} from '../../lib/inventory/model';
import { countSummary } from '../../lib/inventory/operations';
import { ConfirmDialog, Field, PageHeading, Section, Thumbnail } from '../catalogue/Controls';
import { DeltaMark, InventorySubnav, useInventoryMutation } from './InventoryShell';

const statusLabels = new Map<string, string>(stockCountStatuses);
const formatDate = new Intl.DateTimeFormat('en-TZ', {
  dateStyle: 'medium',
  timeZone: 'Africa/Dar_es_Salaam',
});

function CountStatusMark({ status }: { status: StockCount['status'] }) {
  const tone = status === 'completed' ? 'success' : status === 'cancelled' ? 'neutral' : 'warning';
  return (
    <span className="admin-status" data-tone={tone}>
      <i aria-hidden="true" />
      {statusLabels.get(status) ?? status}
    </span>
  );
}

export function StockCountsListing({
  initialInventory,
  initialCatalogue,
}: {
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const { inventory, catalogue, pending, feedback, mutate } = useInventoryMutation(
    initialInventory,
    initialCatalogue,
  );
  const [cancelTarget, setCancelTarget] = useState<StockCount>();
  const summary = summarizeInventory(catalogue, inventory);
  const locMap = new Map(inventory.locations.map(l => [l.id, l.name]));

  async function confirmCancel() {
    if (!cancelTarget) return;
    const res = await mutate(
      'count-cancel',
      { countId: cancelTarget.id },
      `Cancelled stock count ${cancelTarget.reference}.`,
    );
    if (res.ok) setCancelTarget(undefined);
  }

  return (
    <div className="inv-stack">
      <PageHeading
        title="Stock counts"
        description="Compare recorded inventory with physical stock and reconcile discrepancies."
        actions={
          <Link className="catalog-button catalog-primary" href="/admin/inventory/stock-counts/new">
            <Plus size={16} />
            Create stock count
          </Link>
        }
      />
      <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
      {feedback}

      <section className="admin-panel catalog-table-panel">
        {inventory.counts.length ? (
          <div className="admin-table-scroll">
            <table className="admin-table catalog-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Location</th>
                  <th className="inv-num">Variants</th>
                  <th className="inv-num">Discrepancies</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Completed</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {inventory.counts.map(count => {
                  const stats = countSummary(count);
                  const discrepancies = stats.positive + stats.negative;
                  const open = count.status !== 'completed' && count.status !== 'cancelled';
                  return (
                    <tr key={count.id}>
                      <th scope="row">
                        <Link
                          className="catalog-link"
                          href={`/admin/inventory/stock-counts/${count.id}`}
                        >
                          <code>{count.reference}</code>
                        </Link>
                      </th>
                      <td>{locMap.get(count.locationId) ?? 'Unknown'}</td>
                      <td className="inv-num">
                        {stats.counted}/{stats.total}
                      </td>
                      <td className="inv-num">{discrepancies}</td>
                      <td>
                        <CountStatusMark status={count.status} />
                      </td>
                      <td>{formatDate.format(new Date(count.createdAt))}</td>
                      <td>
                        {count.completedAt ? formatDate.format(new Date(count.completedAt)) : '—'}
                      </td>
                      <td>
                        <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                          <Link
                            className="catalog-button"
                            href={`/admin/inventory/stock-counts/${count.id}`}
                          >
                            {count.status === 'completed'
                              ? 'View'
                              : count.status === 'ready-for-review'
                                ? 'Review'
                                : 'Continue'}
                          </Link>
                          {open && (
                            <button
                              type="button"
                              className="catalog-button catalog-text-danger"
                              onClick={() => setCancelTarget(count)}
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty catalog-empty">
            <strong>No stock counts yet</strong>
            <p>
              Start a physical stock count to snapshot expected quantities and reconcile shelf
              inventory.
            </p>
            <Link
              className="catalog-button catalog-primary"
              href="/admin/inventory/stock-counts/new"
            >
              Create stock count
            </Link>
          </div>
        )}
      </section>

      {cancelTarget && (
        <ConfirmDialog
          title={`Cancel stock count ${cancelTarget.reference}?`}
          action="Cancel count"
          danger
          cancel={() => setCancelTarget(undefined)}
          confirm={() => void confirmCancel()}
          pending={pending}
        >
          <p>No inventory balances will be changed. Cancelled stock counts become read-only.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

export function NewStockCountForm({
  initialInventory,
  initialCatalogue,
}: {
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
}) {
  const router = useRouter();
  const { inventory, catalogue, pending, feedback, mutate } = useInventoryMutation(
    initialInventory,
    initialCatalogue,
  );
  const summary = summarizeInventory(catalogue, inventory);
  const activeLocations = inventory.locations.filter(l => l.active);

  const [locationId, setLocationId] = useState(
    inventory.settings.defaultLocationId || activeLocations[0]?.id || '',
  );
  const [scope, setScope] = useState<'all-tracked' | 'selected'>('all-tracked');
  const [category, setCategory] = useState('');
  const [teamId, setTeamId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  const allVariants = listVariantInventory(catalogue, inventory, locationId);
  const matching = allVariants.filter(
    r =>
      (!category || r.product.category === category) &&
      (!teamId || r.product.teamId === teamId) &&
      (!brandId || r.product.brandId === brandId) &&
      (scope === 'selected' || r.tracked),
  );

  async function submit() {
    const res = await mutate(
      'count-create',
      {
        locationId,
        scope,
        variantIds: scope === 'selected' ? selectedIds : undefined,
        category: category || undefined,
        teamId: teamId || undefined,
        brandId: brandId || undefined,
        notes,
      },
      'Stock count snapshot created.',
    );
    if (res.ok && res.createdCountId)
      router.push(`/admin/inventory/stock-counts/${res.createdCountId}`);
  }

  return (
    <div className="inv-stack">
      <PageHeading
        title="Create stock count"
        description="Take a point-in-time snapshot of expected stock at a location before counting."
        back={{ href: '/admin/inventory/stock-counts', label: 'Stock counts' }}
        actions={
          <>
            <Link className="catalog-button" href="/admin/inventory/stock-counts">
              Cancel
            </Link>
            <button
              type="button"
              className="catalog-button catalog-primary"
              disabled={pending || !locationId || !matching.length}
              onClick={() => void submit()}
            >
              {pending ? 'Creating…' : 'Start stock count'}
            </button>
          </>
        }
      />
      <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
      {feedback}

      <div className="catalog-editor-grid">
        <div className="catalog-form-main">
          <Section
            title="Count scope"
            description="Filter by category, team, or brand, or choose specific variants."
          >
            <div className="catalog-two">
              <Field label="Inventory location">
                <select value={locationId} onChange={e => setLocationId(e.target.value)}>
                  {activeLocations.map(l => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.code})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Variant selection">
                <select
                  value={scope}
                  onChange={e => setScope(e.target.value as 'all-tracked' | 'selected')}
                >
                  <option value="all-tracked">All tracked variants</option>
                  <option value="selected">
                    Selected / filtered variants (including untracked)
                  </option>
                </select>
              </Field>
            </div>
            <div className="catalog-three">
              <Field label="Category">
                <select value={category} onChange={e => setCategory(e.target.value)}>
                  <option value="">All categories</option>
                  {categories.map(([id, l]) => (
                    <option key={id} value={id}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Team">
                <select value={teamId} onChange={e => setTeamId(e.target.value)}>
                  <option value="">All teams</option>
                  {catalogue.teams.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Brand">
                <select value={brandId} onChange={e => setBrandId(e.target.value)}>
                  <option value="">All brands</option>
                  {catalogue.brands.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {scope === 'selected' && (
              <div className="catalog-picker" role="group" aria-label="Select variants for count">
                {matching.map(row => (
                  <label className="catalog-picker-row" key={row.variant.id}>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(row.variant.id)}
                      onChange={e =>
                        setSelectedIds(p =>
                          e.target.checked
                            ? [...p, row.variant.id]
                            : p.filter(id => id !== row.variant.id),
                        )
                      }
                    />
                    <span>
                      <strong>
                        {row.product.name} · {row.variant.size}
                      </strong>
                      <small>
                        {row.variant.sku} · Expected: {row.onHand}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <p className="catalog-muted">
              {scope === 'selected' && selectedIds.length > 0
                ? `${selectedIds.length} selected variants`
                : `${matching.length} variants`}{' '}
              will be included in the snapshot.
            </p>
          </Section>
        </div>
        <aside className="catalog-form-side">
          <Section title="Notes">
            <Field label="Internal notes (optional)">
              <textarea
                rows={4}
                value={notes}
                maxLength={1000}
                onChange={e => setNotes(e.target.value)}
              />
            </Field>
          </Section>
        </aside>
      </div>
    </div>
  );
}

export function StockCountDetail({
  countId,
  initialInventory,
  initialCatalogue,
  assets,
}: {
  countId: string;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
}) {
  const { inventory, catalogue, pending, feedback, mutate, setNotice } = useInventoryMutation(
    initialInventory,
    initialCatalogue,
  );
  const summary = summarizeInventory(catalogue, inventory);
  const saved = inventory.counts.find(c => c.id === countId)!;
  const [lines, setLines] = useState<StockCountLine[]>(saved.lines);
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'uncounted' | 'discrepancies'>('all');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [conflicts, setConflicts] =
    useState<{ variantId: string; sku: string; expectedOnHand: number; currentOnHand: number }[]>();

  const readOnly = saved.status === 'completed' || saved.status === 'cancelled';
  const locName = inventory.locations.find(l => l.id === saved.locationId)?.name ?? 'Location';
  const productMap = new Map(catalogue.products.map(p => [p.id, p]));
  const stats = countSummary({ ...saved, lines });
  const progress = stats.total ? Math.round((stats.counted / stats.total) * 100) : 0;

  const shown = lines.filter(line => {
    if (filterMode === 'uncounted' && line.countedOnHand !== null) return false;
    if (
      filterMode === 'discrepancies' &&
      (line.countedOnHand === null || line.countedOnHand === line.expectedOnHand)
    )
      return false;
    if (query.trim()) {
      const hay = `${line.productName} ${line.sku} ${line.size}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  });

  function updateLine(variantId: string, patch: Partial<StockCountLine>) {
    setLines(prev => prev.map(row => (row.variantId === variantId ? { ...row, ...patch } : row)));
  }

  async function saveDraft(status: 'draft' | 'in-progress' | 'ready-for-review' = 'in-progress') {
    await mutate(
      'count-update',
      {
        countId,
        patch: {
          status,
          lines: lines.map(l => ({
            variantId: l.variantId,
            countedOnHand: l.countedOnHand,
            notes: l.notes,
          })),
        },
      },
      status === 'ready-for-review'
        ? 'Stock count marked ready for review.'
        : 'Stock count progress saved.',
    );
  }

  async function complete(acknowledgeConflicts = false) {
    // Save latest entered quantities first, then complete
    const updated = await mutate(
      'count-update',
      {
        countId,
        patch: {
          lines: lines.map(l => ({
            variantId: l.variantId,
            countedOnHand: l.countedOnHand,
            notes: l.notes,
          })),
        },
      },
      'Saved count quantities.',
    );
    if (!updated.ok || !updated.inventory) return;

    const response = await fetch('/admin-api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: updated.inventory.revision,
        action: 'count-complete',
        payload: { countId, acknowledgeConflicts, idempotencyKey: crypto.randomUUID() },
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      if (result.conflicts) {
        setConflicts(result.conflicts);
        return;
      }
      setNotice({ text: result.error || 'Stock count could not be completed.', error: true });
      setReviewOpen(false);
      return;
    }
    setConflicts(undefined);
    setReviewOpen(false);
    window.location.reload();
  }

  return (
    <div className="inv-stack">
      <PageHeading
        title={`Stock count ${saved.reference}`}
        description={`${locName} · ${stats.counted} of ${stats.total} variants counted (${progress}%)`}
        back={{ href: '/admin/inventory/stock-counts', label: 'Stock counts' }}
        actions={
          <>
            <CountStatusMark status={saved.status} />
            {!readOnly && (
              <>
                <button
                  type="button"
                  className="catalog-button"
                  disabled={pending}
                  onClick={() => void saveDraft('draft')}
                >
                  Save draft
                </button>
                <button
                  type="button"
                  className="catalog-button catalog-primary"
                  disabled={pending || stats.counted === 0}
                  onClick={() => {
                    setConflicts(undefined);
                    setReviewOpen(true);
                  }}
                >
                  Review &amp; complete
                </button>
              </>
            )}
          </>
        }
      />
      <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
      {feedback}

      <div
        className="inv-progress"
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Stock count completion"
      >
        <span style={{ width: `${progress}%` }} />
      </div>

      <section className="admin-panel catalog-table-panel">
        <div className="catalog-toolbar">
          <label className="catalog-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder="Search product or SKU"
              onChange={e => setQuery(e.target.value)}
            />
          </label>
          <div className="catalog-actions">
            {(
              [
                ['all', `All (${lines.length})`],
                ['uncounted', `Uncounted (${stats.uncounted})`],
                ['discrepancies', `Discrepancies (${stats.positive + stats.negative})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`catalog-button ${filterMode === key ? 'catalog-primary' : ''}`}
                onClick={() => setFilterMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="admin-table-scroll">
          <table className="admin-table catalog-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Size</th>
                <th>SKU</th>
                <th className="inv-num">Expected</th>
                <th>Counted</th>
                <th className="inv-num">Difference</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(line => {
                const product = productMap.get(line.productId);
                const diff =
                  line.countedOnHand === null ? null : line.countedOnHand - line.expectedOnHand;
                return (
                  <tr key={line.variantId}>
                    <th scope="row">
                      <div className="catalog-row-name">
                        <Thumbnail media={product?.media[0]} assets={assets} />
                        <span>
                          <strong>{line.productName}</strong>
                        </span>
                      </div>
                    </th>
                    <td>{line.size}</td>
                    <td>
                      <code>{line.sku}</code>
                    </td>
                    <td className="inv-num">{line.expectedOnHand}</td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        className="inv-count-input"
                        disabled={readOnly}
                        aria-label={`Counted quantity for ${line.sku}`}
                        placeholder="Uncounted"
                        value={line.countedOnHand === null ? '' : line.countedOnHand}
                        onChange={e =>
                          updateLine(line.variantId, {
                            countedOnHand:
                              e.target.value === ''
                                ? null
                                : Number.isSafeInteger(e.target.valueAsNumber)
                                  ? e.target.valueAsNumber
                                  : null,
                          })
                        }
                      />
                    </td>
                    <td className="inv-num">
                      {diff === null ? (
                        <span className="catalog-muted">—</span>
                      ) : (
                        <DeltaMark value={diff} />
                      )}
                    </td>
                    <td>
                      <input
                        type="text"
                        className="inv-notes-input"
                        disabled={readOnly}
                        maxLength={500}
                        aria-label={`Notes for ${line.sku}`}
                        value={line.notes}
                        onChange={e => updateLine(line.variantId, { notes: e.target.value })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {reviewOpen && (
        <ConfirmDialog
          title={
            conflicts?.length
              ? 'Resolve stock conflicts before completing'
              : `Complete stock count ${saved.reference}?`
          }
          action={
            conflicts?.length ? 'Apply counted quantities anyway' : 'Apply corrections & complete'
          }
          danger={!!conflicts?.length}
          cancel={() => {
            setReviewOpen(false);
            setConflicts(undefined);
          }}
          confirm={() => void complete(!!conflicts?.length)}
          pending={pending}
        >
          <dl className="inv-dl">
            <div>
              <dt>Total variants counted</dt>
              <dd>
                {stats.counted} of {stats.total}
              </dd>
            </div>
            <div>
              <dt>Uncounted variants</dt>
              <dd>{stats.uncounted} (left unchanged)</dd>
            </div>
            <div>
              <dt>Matching variants</dt>
              <dd>{stats.matching}</dd>
            </div>
            <div>
              <dt>Positive discrepancies</dt>
              <dd>{stats.positive}</dd>
            </div>
            <div>
              <dt>Negative discrepancies</dt>
              <dd>{stats.negative}</dd>
            </div>
            <div>
              <dt>Total net adjustment</dt>
              <dd>
                <DeltaMark value={stats.netAdjustment} />
              </dd>
            </div>
          </dl>
          {conflicts && conflicts.length > 0 && (
            <div className="catalog-alert" role="alert">
              <strong>Stock changed since snapshot:</strong>
              <ul>
                {conflicts.map(c => (
                  <li key={c.variantId}>
                    <code>{c.sku}</code>: snapshot expected {c.expectedOnHand}, current on-hand is{' '}
                    {c.currentOnHand}.
                  </li>
                ))}
              </ul>
            </div>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
