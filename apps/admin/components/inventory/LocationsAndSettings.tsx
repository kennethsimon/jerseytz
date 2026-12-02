'use client';

import { useState } from 'react';
import { ArrowLeftRight, Plus, Trash2 } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import {
  availableUnits,
  balanceAt,
  listVariantInventory,
  locationTypes,
  outOfStockBehaviors,
  summarizeInventory,
  type IncomingTransfer,
  type InventoryLocation,
  type InventorySettings,
  type InventoryState,
  type LocationType,
  type OutOfStockBehavior,
} from '../../lib/inventory/model';
import { Amount, Check, ConfirmDialog, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer, InventorySubnav, useInventoryMutation } from './InventoryShell';

const locationTypeMap = new Map<string, string>(locationTypes);

const emptyLocationForm = {
  id: undefined as string | undefined,
  name: '',
  code: '',
  type: 'warehouse' as LocationType,
  region: '',
  district: '',
  street: '',
  contact: '',
  active: true,
  isDefault: false,
  notes: '',
};

export function LocationsView({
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
  const summary = summarizeInventory(catalogue, inventory);

  const [editing, setEditing] = useState<typeof emptyLocationForm>();
  const [deleting, setDeleting] = useState<InventoryLocation>();
  const [transferOpen, setTransferOpen] = useState(false);
  const [receipt, setReceipt] = useState<IncomingTransfer>();
  const [receiptLines, setReceiptLines] = useState<Record<string, number>>({});
  const live = Boolean(inventory.transfers);

  const activeLocations = inventory.locations.filter(l => l.active);
  const [srcLoc, setSrcLoc] = useState(activeLocations[0]?.id ?? '');
  const [dstLoc, setDstLoc] = useState(activeLocations[1]?.id ?? '');
  const [transferRef, setTransferRef] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [transferLines, setTransferLines] = useState<{ variantId: string; quantity: number }[]>([]);
  const [pickVariant, setPickVariant] = useState('');

  const allVariants = listVariantInventory(catalogue, inventory);

  async function saveLoc() {
    if (!editing) return;
    const res = await mutate(
      'location-save',
      editing,
      editing.id ? 'Location updated.' : 'Location created.',
    );
    if (res.ok) setEditing(undefined);
  }

  async function removeLoc() {
    if (!deleting) return;
    const res = await mutate(
      'location-delete',
      { locationId: deleting.id },
      `Deleted ${deleting.name}.`,
    );
    if (res.ok) setDeleting(undefined);
  }

  async function submitTransfer() {
    const res = await mutate(
      'transfer',
      {
        idempotencyKey: crypto.randomUUID(),
        sourceLocationId: srcLoc,
        destinationLocationId: dstLoc,
        reference: transferRef,
        notes: transferNotes,
        lines: transferLines,
      },
      live ? 'Stock dispatched. Record receipt at the destination.' : 'Stock transferred.',
    );
    if (res.ok) {
      setTransferLines([]);
      setTransferRef('');
      setTransferNotes('');
      setTransferOpen(false);
    }
  }

  async function receiveTransfer() {
    if (!receipt) return;
    const lines = Object.entries(receiptLines)
      .filter(([, quantity]) => Number.isInteger(quantity) && quantity > 0)
      .map(([variantId, quantity]) => ({ variantId, quantity }));
    if (!lines.length) return;
    const result = await mutate(
      'transfer-receive',
      { transferId: receipt.id, lines },
      'Receipt recorded.',
    );
    if (result.ok) setReceipt(undefined);
  }

  return (
    <div className="inv-stack">
      <PageHeading
        title="Inventory locations"
        description="Manage warehouses, retail stores, and fulfillment locations."
        actions={
          <>
            <button
              type="button"
              className="catalog-button"
              disabled={activeLocations.length < 2}
              onClick={() => {
                setSrcLoc(activeLocations[0]?.id ?? '');
                setDstLoc(activeLocations[1]?.id ?? '');
                setTransferOpen(true);
              }}
            >
              <ArrowLeftRight size={15} />
              Transfer stock
            </button>
            <button
              type="button"
              className="catalog-button catalog-primary"
              onClick={() => setEditing({ ...emptyLocationForm })}
            >
              <Plus size={16} />
              Add location
            </button>
          </>
        }
      />
      <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
      {feedback}

      <section className="admin-panel catalog-table-panel">
        <div className="admin-table-scroll">
          <table className="admin-table catalog-table">
            <thead>
              <tr>
                <th>Location</th>
                <th>Code</th>
                <th>Type</th>
                <th>Address / Area</th>
                <th className="inv-num">Tracked variants</th>
                <th className="inv-num">Available units</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {inventory.locations.map(loc => {
                const locBalances = inventory.balances.filter(b => b.locationId === loc.id);
                const avail = locBalances.reduce((s, b) => s + availableUnits(b), 0);
                const address =
                  [loc.street, loc.district, loc.region].filter(Boolean).join(', ') || '—';
                return (
                  <tr key={loc.id}>
                    <th scope="row">
                      <strong>{loc.name}</strong>
                      {loc.isDefault && <small className="catalog-muted"> · Default</small>}
                    </th>
                    <td>
                      <code>{loc.code}</code>
                    </td>
                    <td>{locationTypeMap.get(loc.type) ?? loc.type}</td>
                    <td>{address}</td>
                    <td className="inv-num">{locBalances.length}</td>
                    <td className="inv-num">
                      <strong>{avail}</strong>
                    </td>
                    <td>
                      <span className="admin-status" data-tone={loc.active ? 'success' : 'neutral'}>
                        <i aria-hidden="true" />
                        {loc.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="catalog-actions" style={{ justifyContent: 'flex-start' }}>
                        <button
                          type="button"
                          className="catalog-button"
                          onClick={() =>
                            setEditing({
                              id: loc.id,
                              name: loc.name,
                              code: loc.code,
                              type: loc.type,
                              region: loc.region,
                              district: loc.district,
                              street: loc.street,
                              contact: loc.contact,
                              active: loc.active,
                              isDefault: loc.isDefault,
                              notes: loc.notes,
                            })
                          }
                        >
                          Edit
                        </button>
                        {!loc.isDefault && (
                          <button
                            type="button"
                            className="catalog-button catalog-text-danger"
                            onClick={() => setDeleting(loc)}
                          >
                            Delete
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
      </section>

      {editing && (
        <Drawer
          title={editing.id ? 'Edit location' : 'Create location'}
          onClose={() => setEditing(undefined)}
          footer={
            <>
              <button
                type="button"
                className="catalog-button"
                onClick={() => setEditing(undefined)}
                disabled={pending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="catalog-button catalog-primary"
                disabled={pending}
                onClick={() => void saveLoc()}
              >
                {pending ? 'Saving…' : 'Save location'}
              </button>
            </>
          }
        >
          <Field label="Location name">
            <input
              required
              value={editing.name}
              maxLength={120}
              onChange={e => setEditing({ ...editing, name: e.target.value })}
            />
          </Field>
          <div className="catalog-two">
            <Field label="Location code" hint="Unique uppercase code, e.g. DSM-WH1">
              <input
                required
                disabled={live && Boolean(editing.id)}
                value={editing.code}
                maxLength={24}
                onChange={e => setEditing({ ...editing, code: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="Location type">
              <select
                value={editing.type}
                onChange={e => setEditing({ ...editing, type: e.target.value as LocationType })}
              >
                {locationTypes.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="catalog-two">
            <Field label="Region">
              <input
                value={editing.region}
                maxLength={100}
                placeholder="e.g. Dar es Salaam"
                onChange={e => setEditing({ ...editing, region: e.target.value })}
              />
            </Field>
            <Field label="District">
              <input
                value={editing.district}
                maxLength={100}
                placeholder="e.g. Kinondoni"
                onChange={e => setEditing({ ...editing, district: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Street or area">
            <input
              value={editing.street}
              maxLength={200}
              onChange={e => setEditing({ ...editing, street: e.target.value })}
            />
          </Field>
          <Field label="Contact information (optional)">
            <input
              value={editing.contact}
              maxLength={160}
              onChange={e => setEditing({ ...editing, contact: e.target.value })}
            />
          </Field>
          <Check
            label="Location is active"
            checked={editing.active}
            onChange={active => setEditing({ ...editing, active })}
          />
          <Check
            label="Set as default fulfillment location"
            checked={editing.isDefault}
            onChange={isDefault => setEditing({ ...editing, isDefault })}
          />
          <Field label="Notes">
            <textarea
              rows={3}
              value={editing.notes}
              maxLength={live ? 500 : 1000}
              onChange={e => setEditing({ ...editing, notes: e.target.value })}
            />
          </Field>
        </Drawer>
      )}

      {live && (
        <Section title="Incoming transfers">
          {inventory.transfers
            ?.filter(transfer => ['in_transit', 'partially_received'].includes(transfer.status))
            .map(transfer => (
              <div key={transfer.id} className="catalog-picker-row">
                <span>
                  <strong>{transfer.reference}</strong>
                  <small>
                    {
                      inventory.locations.find(
                        location => location.id === transfer.destinationLocationId,
                      )?.name
                    }
                  </small>
                </span>
                <button
                  type="button"
                  className="catalog-button"
                  disabled={pending}
                  onClick={() => {
                    setReceipt(transfer);
                    setReceiptLines({});
                  }}
                >
                  Record receipt
                </button>
              </div>
            ))}
          {!inventory.transfers?.some(transfer =>
            ['in_transit', 'partially_received'].includes(transfer.status),
          ) && <p>No incoming transfers.</p>}
        </Section>
      )}
      {receipt && (
        <Drawer
          title={`Receive ${receipt.reference}`}
          onClose={() => setReceipt(undefined)}
          footer={
            <button
              type="button"
              className="catalog-button catalog-primary"
              disabled={pending || !Object.values(receiptLines).some(quantity => quantity > 0)}
              onClick={() => void receiveTransfer()}
            >
              Save receipt
            </button>
          }
        >
          {receipt.items
            .filter(line => line.dispatchedQty > line.receivedQty)
            .map(line => {
              const variant = allVariants.find(row => row.variant.id === line.variantId);
              const remaining = line.dispatchedQty - line.receivedQty;
              return (
                <Field
                  key={line.variantId}
                  label={`${variant?.variant.sku ?? line.variantId} · ${remaining} remaining`}
                >
                  <input
                    type="number"
                    min={0}
                    max={remaining}
                    value={receiptLines[line.variantId] ?? 0}
                    onChange={event =>
                      setReceiptLines(current => ({
                        ...current,
                        [line.variantId]: Math.min(
                          remaining,
                          Math.max(0, event.target.valueAsNumber || 0),
                        ),
                      }))
                    }
                  />
                </Field>
              );
            })}
        </Drawer>
      )}

      {transferOpen && (
        <Drawer
          title="Transfer stock between locations"
          onClose={() => setTransferOpen(false)}
          footer={
            <>
              <button
                type="button"
                className="catalog-button"
                onClick={() => setTransferOpen(false)}
                disabled={pending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="catalog-button catalog-primary"
                disabled={pending || !transferLines.length || srcLoc === dstLoc}
                onClick={() => void submitTransfer()}
              >
                {pending ? 'Saving…' : live ? 'Dispatch stock' : 'Complete transfer'}
              </button>
            </>
          }
        >
          <p className="catalog-muted">
            {live
              ? 'Dispatch deducts available stock at the source. The destination can record partial or complete receipt.'
              : 'Transfers move available stock between active locations and record paired outgoing and incoming movements.'}
          </p>
          <Field label="Source location">
            <select value={srcLoc} onChange={e => setSrcLoc(e.target.value)}>
              {activeLocations.map(l => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.code})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Destination location">
            <select value={dstLoc} onChange={e => setDstLoc(e.target.value)}>
              {activeLocations.map(l => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.code})
                </option>
              ))}
            </select>
          </Field>
          <div className="catalog-media-picker">
            <Field label="Add variant">
              <select value={pickVariant} onChange={e => setPickVariant(e.target.value)}>
                <option value="">Select a variant</option>
                {allVariants
                  .filter(r => !transferLines.some(l => l.variantId === r.variant.id))
                  .map(r => {
                    const avail = availableUnits(balanceAt(inventory, r.variant.id, srcLoc));
                    return (
                      <option key={r.variant.id} value={r.variant.id}>
                        {r.product.name} · {r.variant.size} ({r.variant.sku}) — {avail} avail.
                      </option>
                    );
                  })}
              </select>
            </Field>
            <button
              type="button"
              className="catalog-button"
              disabled={!pickVariant}
              onClick={() => {
                setTransferLines(p => [...p, { variantId: pickVariant, quantity: 1 }]);
                setPickVariant('');
              }}
            >
              Add
            </button>
          </div>
          {transferLines.map(line => {
            const row = allVariants.find(r => r.variant.id === line.variantId);
            const maxAvail = availableUnits(balanceAt(inventory, line.variantId, srcLoc));
            return (
              <div className="catalog-picker-row" key={line.variantId}>
                <span>
                  <strong>
                    {row?.product.name} · {row?.variant.size}
                  </strong>
                  <small>
                    {row?.variant.sku} · Max {maxAvail}
                  </small>
                </span>
                <input
                  type="number"
                  className="inv-count-input"
                  min={1}
                  max={Math.max(1, maxAvail)}
                  value={line.quantity}
                  onChange={e =>
                    setTransferLines(p =>
                      p.map(i =>
                        i.variantId === line.variantId
                          ? { ...i, quantity: e.target.valueAsNumber }
                          : i,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="admin-icon"
                  onClick={() =>
                    setTransferLines(p => p.filter(i => i.variantId !== line.variantId))
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
          {!live && (
            <Field label="Reference (optional)">
              <input
                value={transferRef}
                placeholder="e.g. TRF-DSM-01"
                onChange={e => setTransferRef(e.target.value)}
              />
            </Field>
          )}
          <Field label="Notes (optional)">
            <textarea
              rows={2}
              value={transferNotes}
              onChange={e => setTransferNotes(e.target.value)}
            />
          </Field>
        </Drawer>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          action="Delete location"
          danger
          cancel={() => setDeleting(undefined)}
          confirm={() => void removeLoc()}
          pending={pending}
        >
          <p>Locations with existing stock, movements, or stock counts cannot be deleted.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

export function InventorySettingsView({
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
  const live = Boolean(inventory.transfers);
  const summary = summarizeInventory(catalogue, inventory);
  const [settings, setSettings] = useState<InventorySettings>(inventory.settings);
  const [initQty, setInitQty] = useState<number | null>(10);
  const [initOpen, setInitOpen] = useState(false);

  const unverifiedVariants = listVariantInventory(catalogue, inventory).filter(
    r => r.status === 'unverified',
  );

  async function save() {
    await mutate('settings-save', settings, 'Inventory settings saved.');
  }

  async function initializeUnverified() {
    if (
      initQty === null ||
      !Number.isSafeInteger(initQty) ||
      initQty < 0 ||
      !unverifiedVariants.length
    )
      return;
    const res = await mutate(
      'adjust',
      {
        idempotencyKey: crypto.randomUUID(),
        locationId: settings.defaultLocationId,
        type: 'set',
        reason: 'new-stock',
        externalRef: 'INIT-STOCK',
        notes: 'Initial verified stock setup for unverified variants',
        lines: unverifiedVariants.map(r => ({ variantId: r.variant.id, quantity: initQty })),
      },
      `Initialized verified stock (${initQty} units each) for ${unverifiedVariants.length} variants.`,
    );
    if (res.ok) setInitOpen(false);
  }

  return (
    <div className="inv-stack">
      <PageHeading
        title="Inventory settings"
        description="Configure default tracking, thresholds, storefront out-of-stock behaviour, and unverified stock handling."
        actions={
          <button
            type="button"
            className="catalog-button catalog-primary"
            disabled={pending}
            onClick={() => void save()}
          >
            {pending ? 'Saving…' : 'Save settings'}
          </button>
        }
      />
      <InventorySubnav lowStockCount={summary.lowStockCount + summary.outOfStockCount} />
      {feedback}

      <div className="catalog-editor-grid">
        <div className="catalog-form-main">
          <Section title="Tracking & replenishment defaults">
            {!live && (
              <Check
                label="Enable inventory tracking by default for new variants"
                checked={settings.defaultTracking}
                onChange={defaultTracking => setSettings(s => ({ ...s, defaultTracking }))}
              />
            )}
            <div className="catalog-two">
              <Amount
                label="Default low-stock threshold"
                value={settings.defaultLowStockThreshold}
                onChange={v => setSettings(s => ({ ...s, defaultLowStockThreshold: v ?? 0 }))}
              />
              <Amount
                label="Default reorder quantity"
                value={settings.defaultReorderQuantity}
                onChange={v => setSettings(s => ({ ...s, defaultReorderQuantity: v ?? 0 }))}
              />
            </div>
            {!live && (
              <Field label="Default inventory location">
                <select
                  value={settings.defaultLocationId}
                  onChange={e => setSettings(s => ({ ...s, defaultLocationId: e.target.value }))}
                >
                  {inventory.locations
                    .filter(l => l.active)
                    .map(l => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.code})
                      </option>
                    ))}
                </select>
              </Field>
            )}
          </Section>

          <Section
            title="Storefront availability behaviour"
            description="Control how out-of-stock tracked variants appear on JerseyTZ storefront pages. Overselling is disabled by default."
          >
            <Field label="Out-of-stock storefront behaviour">
              <select
                value={settings.outOfStockBehavior}
                onChange={e =>
                  setSettings(s => ({
                    ...s,
                    outOfStockBehavior: e.target.value as OutOfStockBehavior,
                  }))
                }
              >
                {outOfStockBehaviors.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            {!live && (
              <Field label="Unverified stock behaviour">
                <select
                  value={settings.unverifiedBehavior}
                  onChange={e =>
                    setSettings(s => ({
                      ...s,
                      unverifiedBehavior: e.target.value as InventorySettings['unverifiedBehavior'],
                    }))
                  }
                >
                  <option value="allow-preview">
                    Allow preview browsing with unverified stock disclaimer
                  </option>
                  <option value="require-initialization">
                    Require verified stock before allowing storefront selection
                  </option>
                </select>
              </Field>
            )}
          </Section>

          <Section title="Display preferences">
            <Check
              label="Show incoming quantity column by default"
              checked={settings.showIncoming}
              onChange={showIncoming => setSettings(s => ({ ...s, showIncoming }))}
            />
            <Check
              label="Show unavailable quantity column by default"
              checked={settings.showUnavailable}
              onChange={showUnavailable => setSettings(s => ({ ...s, showUnavailable }))}
            />
          </Section>
        </div>

        {!live && (
          <aside className="catalog-form-side">
            <Section
              title="Initialize unverified stock"
              description="Sample storefront variants remain unverified until you explicitly set real physical stock."
            >
              <p className="catalog-muted">
                <strong>{unverifiedVariants.length}</strong> variant
                {unverifiedVariants.length === 1 ? '' : 's'} currently have unverified stock.
              </p>
              <button
                type="button"
                className="catalog-button"
                disabled={!unverifiedVariants.length || pending}
                onClick={() => setInitOpen(true)}
              >
                Initialize {unverifiedVariants.length} unverified variants
              </button>
            </Section>
          </aside>
        )}
      </div>

      {initOpen && (
        <ConfirmDialog
          title="Initialize unverified variants"
          action="Initialize stock"
          cancel={() => setInitOpen(false)}
          confirm={() => void initializeUnverified()}
          pending={pending}
        >
          <p>
            Set an initial physical on-hand quantity at the default location for all{' '}
            <strong>{unverifiedVariants.length}</strong> unverified variants. Every initialized
            variant will record an immutable movement.
          </p>
          <Amount
            label="Initial on-hand quantity per variant"
            value={initQty}
            onChange={setInitQty}
          />
        </ConfirmDialog>
      )}
    </div>
  );
}
