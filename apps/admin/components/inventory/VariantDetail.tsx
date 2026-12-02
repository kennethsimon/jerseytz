'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, PackagePlus } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import {
  movementTypes,
  summarizeInventory,
  variantInventoryRow,
  type InventoryState,
  type StockPolicy,
} from '../../lib/inventory/model';
import { Amount, Check, Field, PageHeading, Section, Thumbnail } from '../catalogue/Controls';
import { DeltaMark, InventorySubnav, StockBadge, useInventoryMutation } from './InventoryShell';

const movementLabel = new Map<string, string>(movementTypes);
const formatDateTime = new Intl.DateTimeFormat('en-TZ', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Dar_es_Salaam',
});

export function VariantDetail({
  variantId,
  initialInventory,
  initialCatalogue,
  assets,
}: {
  variantId: string;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
}) {
  const { inventory, catalogue, pending, feedback, mutate } = useInventoryMutation(
    initialInventory,
    initialCatalogue,
  );
  const live = Boolean(inventory.transfers);
  const summary = summarizeInventory(catalogue, inventory);

  let foundProduct = catalogue.products[0];
  let foundVariant = foundProduct?.variants[0];
  for (const product of catalogue.products) {
    const match = product.variants.find(v => v.id === variantId);
    if (match) {
      foundProduct = product;
      foundVariant = match;
      break;
    }
  }

  const row = variantInventoryRow(catalogue, inventory, foundProduct, foundVariant);
  const brand = catalogue.brands.find(b => b.id === foundProduct.brandId)?.name;

  const [tracked, setTracked] = useState(row.config.tracked);
  const [threshold, setThreshold] = useState<number | null>(row.config.lowStockThreshold);
  const [reorderQty, setReorderQty] = useState<number | null>(row.config.reorderQuantity);
  const [policy, setPolicy] = useState<StockPolicy>(row.config.policy);
  const [primaryLocationId, setPrimaryLocationId] = useState(row.config.primaryLocationId);
  const [incomingLoc, setIncomingLoc] = useState(row.config.primaryLocationId);
  const [incomingQty, setIncomingQty] = useState<number | null>(
    row.locationBreakdown.find(b => b.location.id === row.config.primaryLocationId)?.balance
      .incoming ?? 0,
  );

  const movements = inventory.movements.filter(m => m.variantId === variantId).slice(0, 12);

  async function saveConfig() {
    await mutate(
      'bulk-config',
      {
        variantIds: [variantId],
        tracked,
        lowStockThreshold: threshold,
        reorderQuantity: reorderQty ?? 0,
        policy,
        primaryLocationId,
        incoming: { locationId: incomingLoc, quantity: incomingQty ?? 0 },
      },
      `Saved inventory configuration for ${foundVariant.sku}.`,
    );
  }

  return (
    <div className="inv-stack">
      <PageHeading
        title={`${foundProduct.name} · Size ${foundVariant.size}`}
        description={[foundVariant.sku, brand, foundProduct.season].filter(Boolean).join(' · ')}
        back={{ href: '/admin/inventory', label: 'Inventory' }}
        actions={
          <>
            <StockBadge status={row.status} />
            <Link className="catalog-button" href={`/admin/products/${foundProduct.id}`}>
              Open product <ArrowUpRight size={14} />
            </Link>
            <Link
              className="catalog-button"
              href={`/admin/inventory/adjustments/new?variant=${encodeURIComponent(variantId)}&type=receive`}
            >
              <PackagePlus size={15} />
              Receive stock
            </Link>
            <Link
              className="catalog-button catalog-primary"
              href={`/admin/inventory/adjustments/new?variant=${encodeURIComponent(variantId)}`}
            >
              Adjust stock
            </Link>
          </>
        }
      />
      <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
      {feedback}

      <dl className="inv-summary" aria-label="Variant stock summary">
        <div className="inv-stat">
          <dt>On hand</dt>
          <dd>{row.tracked && row.verified ? row.onHand : '—'}</dd>
          <small>Physical units</small>
        </div>
        <div className="inv-stat">
          <dt>Available</dt>
          <dd>{row.tracked && row.verified ? row.available : '—'}</dd>
          <small>On hand − reserved − unavailable</small>
        </div>
        <div className="inv-stat">
          <dt>Reserved</dt>
          <dd>{row.tracked && row.verified ? row.reserved : '—'}</dd>
          <small>Allocated to orders</small>
        </div>
        <div className="inv-stat">
          <dt>Unavailable</dt>
          <dd>{row.tracked && row.verified ? row.unavailable : '—'}</dd>
          <small>Damaged or held</small>
        </div>
        <div className="inv-stat">
          <dt>Incoming</dt>
          <dd>{row.tracked && row.verified ? row.incoming : '—'}</dd>
          <small>Excluded from available</small>
        </div>
      </dl>

      <div className="catalog-editor-grid">
        <div className="catalog-form-main">
          <Section
            title="Stock by location"
            description="Quantities recorded at each configured fulfillment or storage location."
          >
            <div className="admin-table-scroll">
              <table className="admin-table catalog-table" style={{ minWidth: 520 }}>
                <thead>
                  <tr>
                    <th>Location</th>
                    <th>Code</th>
                    <th className="inv-num">On hand</th>
                    <th className="inv-num">Reserved</th>
                    <th className="inv-num">Unavailable</th>
                    <th className="inv-num">Available</th>
                    <th className="inv-num">Incoming</th>
                  </tr>
                </thead>
                <tbody>
                  {row.locationBreakdown.map(({ location, balance, available }) => (
                    <tr key={location.id}>
                      <th scope="row">
                        {location.name}
                        {location.isDefault ? ' (Default)' : ''}
                        {!location.active ? ' · Inactive' : ''}
                      </th>
                      <td>
                        <code>{location.code}</code>
                      </td>
                      <td className="inv-num">
                        {row.tracked && row.verified ? balance.onHand : '—'}
                      </td>
                      <td className="inv-num">
                        {row.tracked && row.verified ? balance.reserved : '—'}
                      </td>
                      <td className="inv-num">
                        {row.tracked && row.verified ? balance.unavailable : '—'}
                      </td>
                      <td className="inv-num">
                        <strong>{row.tracked && row.verified ? available : '—'}</strong>
                      </td>
                      <td className="inv-num">
                        {row.tracked && row.verified ? balance.incoming : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section
            title="Recent stock movements"
            description="Immutable audit trail of stock changes for this variant."
          >
            {movements.length ? (
              <>
                <div className="admin-table-scroll">
                  <table className="admin-table catalog-table" style={{ minWidth: 620 }}>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th className="inv-num">Change</th>
                        <th className="inv-num">Previous</th>
                        <th className="inv-num">New</th>
                        <th>Location</th>
                        <th>Reference</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.map(m => (
                        <tr key={m.id}>
                          <td>
                            <time dateTime={m.date}>{formatDateTime.format(new Date(m.date))}</time>
                          </td>
                          <td>{movementLabel.get(m.type) ?? m.type}</td>
                          <td className="inv-num">
                            <DeltaMark value={m.delta} />
                          </td>
                          <td className="inv-num">{m.previousAvailable}</td>
                          <td className="inv-num">{m.newAvailable}</td>
                          <td>{m.locationName}</td>
                          <td>
                            <code>{m.externalRef || m.reference}</code>
                          </td>
                          <td>{m.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Link
                  className="catalog-link"
                  href={`/admin/inventory/movements?variant=${encodeURIComponent(variantId)}`}
                >
                  View full movement history →
                </Link>
              </>
            ) : (
              <p className="catalog-muted">
                No stock movements have been recorded for this variant yet.
              </p>
            )}
          </Section>
        </div>

        <aside className="catalog-form-side">
          <Section title="Variant identity">
            <div className="catalog-row-name">
              <Thumbnail media={foundProduct.media[0]} assets={assets} />
              <span>
                <strong>{foundProduct.name}</strong>
                <small>
                  Size {foundVariant.size} · {foundVariant.sku}
                </small>
              </span>
            </div>
          </Section>
          <Section title="Inventory configuration">
            <Check
              label="Track inventory for this variant"
              checked={tracked}
              onChange={setTracked}
            />
            <Amount
              label="Low-stock threshold"
              value={threshold}
              onChange={setThreshold}
              optional
            />
            <Amount label="Reorder quantity" value={reorderQty} onChange={setReorderQty} />
            <Field label="Stock availability policy">
              <select value={policy} onChange={e => setPolicy(e.target.value as StockPolicy)}>
                <option value="deny">Stop selling when out of stock (Recommended)</option>
                <option value="allow-backorder">Allow backorder when out of stock</option>
              </select>
            </Field>
            {!live && (
              <>
                <Field label="Primary storage location">
                  <select
                    value={primaryLocationId}
                    onChange={e => setPrimaryLocationId(e.target.value)}
                  >
                    {inventory.locations.map(l => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Incoming stock location">
                  <select
                    value={incomingLoc}
                    onChange={e => {
                      setIncomingLoc(e.target.value);
                      setIncomingQty(
                        row.locationBreakdown.find(b => b.location.id === e.target.value)?.balance
                          .incoming ?? 0,
                      );
                    }}
                  >
                    {inventory.locations.map(l => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Amount
                  label="Incoming quantity (not sellable)"
                  value={incomingQty}
                  onChange={setIncomingQty}
                />
              </>
            )}
            <button
              type="button"
              className="catalog-button catalog-primary"
              disabled={pending}
              onClick={() => void saveConfig()}
            >
              {pending ? 'Saving…' : 'Save configuration'}
            </button>
          </Section>
        </aside>
      </div>
    </div>
  );
}
