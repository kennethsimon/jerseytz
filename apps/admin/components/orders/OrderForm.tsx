'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { formatPrice } from '../../lib/commerce';
import type { Catalogue } from '../../lib/catalogue/model';
import { listVariantInventory, type InventoryState } from '../../lib/inventory/model';
import {
  orderSources,
  type DraftOrder,
  type DraftOrderItem,
  type OrderAddress,
  type OrderCustomer,
  type OrderSource,
  type OrdersState,
} from '../../lib/orders/model';
import { Amount, Check, ConfirmDialog, Field, PageHeading, Section, Thumbnail, useUnsavedChanges } from '../catalogue/Controls';
import { OrdersSubnav, useOrdersMutation } from './OrdersShell';

const emptyCustomer: OrderCustomer = { firstName: '', lastName: '', phone: '', email: '', isGuest: true };
const emptyAddress: OrderAddress = {
  method: 'Manual delivery', region: '', district: '', ward: '', street: '', building: '', landmark: '', instructions: '', deliveryFee: 0,
};

export function OrderForm({ initialOrders, initialInventory, initialCatalogue, assets, draft }: {
  initialOrders: OrdersState;
  initialInventory: InventoryState;
  initialCatalogue: Catalogue;
  assets: string[];
  draft?: DraftOrder;
}) {
  const router = useRouter();
  const { orders, inventory, catalogue, pending, feedback, mutate } = useOrdersMutation(initialOrders, initialInventory, initialCatalogue);
  const activeLocations = inventory.locations.filter(l => l.active);
  const defaultLoc = inventory.settings.defaultLocationId || activeLocations[0]?.id || '';

  const [source, setSource] = useState<OrderSource>(draft?.source ?? 'whatsapp');
  const [customer, setCustomer] = useState<OrderCustomer>(draft?.customer ?? emptyCustomer);
  const [address, setAddress] = useState<OrderAddress>(draft?.address ?? emptyAddress);
  const [items, setItems] = useState<DraftOrderItem[]>(draft?.items ?? []);
  const [discountTotal, setDiscountTotal] = useState<number>(draft?.discountTotal ?? 0);
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [recordPayment, setRecordPayment] = useState(false);
  const [payMethod, setPayMethod] = useState('M-Pesa (manual dev record)');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [reserveImmediately, setReserveImmediately] = useState(true);
  const [pickerQuery, setPickerQuery] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const dirty = items.length > 0 || !!customer.firstName || !!customer.phone;
  const allowLeave = useUnsavedChanges(dirty);

  const allVariants = listVariantInventory(catalogue, inventory);
  const pickable = allVariants.filter(row => {
    if (!pickerQuery.trim()) return true;
    const text = `${row.product.name} ${row.variant.size} ${row.variant.sku}`.toLowerCase();
    return text.includes(pickerQuery.trim().toLowerCase());
  });

  function addVariant(productId: string, variantId: string) {
    setItems(prev => [
      ...prev,
      { id: crypto.randomUUID(), productId, variantId, locationId: defaultLoc, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' },
    ]);
  }

  function updateItem(id: string, patch: Partial<DraftOrderItem>) {
    setItems(prev => prev.map(row => row.id === id ? { ...row, ...patch } : row));
  }

  let merchandiseSubtotal = 0;
  let personalizationTotal = 0;
  for (const item of items) {
    const product = catalogue.products.find(p => p.id === item.productId);
    const variant = product?.variants.find(v => v.id === item.variantId);
    const unit = Math.max(0, (variant?.price ?? product?.price ?? 0) + item.priceAdjustment);
    merchandiseSubtotal += unit * item.quantity;
    if (item.personalization && (item.personalization.name.trim() || item.personalization.number.trim())) {
      personalizationTotal += (product?.personalization.fee ?? 0) * item.quantity;
    }
  }
  const grandTotal = Math.max(0, merchandiseSubtotal + personalizationTotal - discountTotal) + address.deliveryFee;

  async function handleSaveDraft() {
    const res = await mutate('draft-save', {
      id: draft?.id,
      source,
      customer,
      address,
      items,
      discountTotal,
      notes,
    }, draft ? `Updated draft #${draft.reference}.` : 'Saved order as draft.');
    if (res.ok) {
      allowLeave.current = true;
      router.push('/admin/orders/drafts');
    }
  }

  async function handleCreateOrder() {
    const res = await mutate('order-create', {
      idempotencyKey: crypto.randomUUID(),
      draftId: draft?.id,
      source,
      customer,
      address,
      items,
      discountTotal,
      notes,
      reserveImmediately,
      payment: recordPayment ? { recordNow: true, method: payMethod, reference: payRef, notes: payNotes } : undefined,
    }, 'Order created.');
    setConfirmOpen(false);
    if (res.ok && res.meta?.orderId) {
      allowLeave.current = true;
      router.push(`/admin/orders/${res.meta.orderId}`);
    }
  }

  return <div className="inv-stack">
    <PageHeading
      title={draft ? `Edit draft #${draft.reference}` : 'Create order'}
      description="Record a manual order from WhatsApp, Instagram, walk-in retail, or phone."
      back={{ href: draft ? '/admin/orders/drafts' : '/admin/orders', label: draft ? 'Draft orders' : 'Orders' }}
      actions={<>
        <Link className="catalog-button" href="/admin/orders">Discard</Link>
        <button type="button" className="catalog-button" disabled={pending || !items.length} onClick={() => void handleSaveDraft()}>Save as draft</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !items.length} onClick={() => setConfirmOpen(true)}>Create order</button>
      </>}
    />
    <OrdersSubnav draftsCount={orders.drafts.length} />
    {feedback}

    <div className="catalog-editor-grid">
      <div className="catalog-form-main">
        <Section title="Products & variants" description="Pick jerseys, set quantities, configure personalization, and choose fulfillment location.">
          <Field label="Search catalogue variants">
            <input type="search" value={pickerQuery} placeholder="Search jersey name, size or SKU" onChange={e => setPickerQuery(e.target.value)} />
          </Field>
          <div className="catalog-picker" role="group" aria-label="Catalogue variants">
            {pickable.slice(0, 15).map(row => <div className="catalog-picker-row" key={row.variant.id}>
              <Thumbnail media={row.product.media[0]} assets={assets} />
              <span><strong>{row.product.name} · {row.variant.size}</strong><small>{row.variant.sku} · {formatPrice(row.variant.price ?? row.product.price)} · {row.tracked && row.verified ? `${row.available} avail.` : 'Unverified stock'}</small></span>
              <button type="button" className="catalog-button" onClick={() => addVariant(row.product.id, row.variant.id)}><Plus size={14} />Add</button>
            </div>)}
          </div>

          {items.length > 0 && <div className="inv-stack" style={{ marginTop: 10 }}>
            {items.map(item => {
              const product = catalogue.products.find(p => p.id === item.productId);
              const variant = product?.variants.find(v => v.id === item.variantId);
              if (!product || !variant) return null;
              return <div key={item.id} className="ord-note" style={{ display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>{product.name} · Size {variant.size} (<code>{variant.sku}</code>) — {formatPrice(variant.price ?? product.price)}</strong>
                  <button type="button" className="admin-icon" aria-label={`Remove ${variant.sku}`} onClick={() => setItems(p => p.filter(i => i.id !== item.id))}><Trash2 size={15} /></button>
                </div>
                <div className="catalog-three">
                  <Amount label="Quantity" value={item.quantity} onChange={v => updateItem(item.id, { quantity: Math.max(1, v ?? 1) })} />
                  <Field label="Location"><select value={item.locationId} onChange={e => updateItem(item.id, { locationId: e.target.value })}>
                    {activeLocations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select></Field>
                  <Field label="Price adjustment (TZS)"><input type="number" step={1} value={item.priceAdjustment} onChange={e => updateItem(item.id, { priceAdjustment: Number.isSafeInteger(e.target.valueAsNumber) ? e.target.valueAsNumber : 0 })} /></Field>
                </div>
                {item.priceAdjustment !== 0 && <Field label="Reason for price adjustment">
                  <input required value={item.priceAdjustmentReason} placeholder="e.g. Loyalty discount" onChange={e => updateItem(item.id, { priceAdjustmentReason: e.target.value })} />
                </Field>}
                {product.personalization.enabled && <div className="catalog-two">
                  {product.personalization.allowName && <Field label={`Print name (+${formatPrice(product.personalization.fee)})`}>
                    <input maxLength={product.personalization.maxNameLength} placeholder="Optional name" value={item.personalization?.name ?? ''}
                      onChange={e => updateItem(item.id, { personalization: { name: e.target.value, number: item.personalization?.number ?? '' } })} />
                  </Field>}
                  {product.personalization.allowNumber && <Field label="Print number">
                    <input inputMode="numeric" placeholder={`${product.personalization.minNumber}–${product.personalization.maxNumber}`} value={item.personalization?.number ?? ''}
                      onChange={e => updateItem(item.id, { personalization: { name: item.personalization?.name ?? '', number: e.target.value } })} />
                  </Field>}
                </div>}
              </div>;
            })}
          </div>}
        </Section>

        <Section title="Customer contact" description="Tanzanian phone format required (e.g. 0712 345 678).">
          <div className="catalog-two">
            <Field label="First name"><input required value={customer.firstName} onChange={e => setCustomer(c => ({ ...c, firstName: e.target.value }))} /></Field>
            <Field label="Last name"><input required value={customer.lastName} onChange={e => setCustomer(c => ({ ...c, lastName: e.target.value }))} /></Field>
            <Field label="Phone number"><input required type="tel" placeholder="0712 345 678" value={customer.phone} onChange={e => setCustomer(c => ({ ...c, phone: e.target.value }))} /></Field>
            <Field label="Email (optional)"><input type="email" value={customer.email} onChange={e => setCustomer(c => ({ ...c, email: e.target.value }))} /></Field>
          </div>
          <Check label="Guest customer (no storefront account linked)" checked={customer.isGuest} onChange={isGuest => setCustomer(c => ({ ...c, isGuest }))} />
        </Section>

        <Section title="Delivery address & manual fee" description="Delivery rates are not invented automatically; enter an explicit manual charge if applicable.">
          <div className="catalog-two">
            <Field label="Delivery method"><input value={address.method} onChange={e => setAddress(a => ({ ...a, method: e.target.value }))} /></Field>
            <Amount label="Manual delivery fee (TZS)" value={address.deliveryFee} onChange={v => setAddress(a => ({ ...a, deliveryFee: v ?? 0 }))} />
            <Field label="Region"><input placeholder="e.g. Dar es Salaam" value={address.region} onChange={e => setAddress(a => ({ ...a, region: e.target.value }))} /></Field>
            <Field label="District"><input placeholder="e.g. Kinondoni" value={address.district} onChange={e => setAddress(a => ({ ...a, district: e.target.value }))} /></Field>
            <Field label="Ward / Shehia"><input value={address.ward} onChange={e => setAddress(a => ({ ...a, ward: e.target.value }))} /></Field>
            <Field label="Street or area"><input value={address.street} onChange={e => setAddress(a => ({ ...a, street: e.target.value }))} /></Field>
            <Field label="Building / House"><input value={address.building} onChange={e => setAddress(a => ({ ...a, building: e.target.value }))} /></Field>
            <Field label="Nearby landmark"><input value={address.landmark} onChange={e => setAddress(a => ({ ...a, landmark: e.target.value }))} /></Field>
          </div>
          <Field label="Delivery instructions"><textarea rows={2} value={address.instructions} onChange={e => setAddress(a => ({ ...a, instructions: e.target.value }))} /></Field>
        </Section>
      </div>

      <aside className="catalog-form-side">
        <Section title="Order source & payment">
          <Field label="Order source"><select value={source} onChange={e => setSource(e.target.value as OrderSource)}>
            {orderSources.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Check label="Reserve inventory immediately" checked={reserveImmediately} onChange={setReserveImmediately} />
          <Check label="Record manual development payment now" checked={recordPayment} onChange={setRecordPayment} />
          {recordPayment && <>
            <p className="catalog-muted">Explicitly logged as a manual development payment — not a provider-verified transaction.</p>
            <Field label="Payment method"><input value={payMethod} onChange={e => setPayMethod(e.target.value)} /></Field>
            <Field label="Payment reference"><input value={payRef} placeholder="e.g. MPESA-DEV-01" onChange={e => setPayRef(e.target.value)} /></Field>
            <Field label="Internal payment notes"><input value={payNotes} onChange={e => setPayNotes(e.target.value)} /></Field>
          </>}
        </Section>

        <Section title="Order summary">
          <Amount label="Order discount (TZS)" value={discountTotal} onChange={v => setDiscountTotal(v ?? 0)} />
          <div className="ord-fin">
            <div><span>Merchandise subtotal</span><span>{formatPrice(merchandiseSubtotal)}</span></div>
            <div><span>Personalization fees</span><span>{formatPrice(personalizationTotal)}</span></div>
            {discountTotal > 0 && <div><span>Discounts</span><span>−{formatPrice(discountTotal)}</span></div>}
            <div><span>Delivery charge</span><span>{formatPrice(address.deliveryFee)}</span></div>
            <div className="ord-fin-total"><span>Total (TZS)</span><span>{formatPrice(grandTotal)}</span></div>
          </div>
          <Field label="Internal order notes"><textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
        </Section>
      </aside>
    </div>

    {confirmOpen && <ConfirmDialog
      title="Create operational order?"
      action="Create order"
      cancel={() => setConfirmOpen(false)}
      confirm={() => void handleCreateOrder()}
      pending={pending}
    >
      <p>Creating this order locks product/variant snapshots ({items.reduce((s, i) => s + i.quantity, 0)} units, total <strong>{formatPrice(grandTotal)}</strong>){reserveImmediately || recordPayment ? ' and reserves verified available stock' : ''}.</p>
    </ConfirmDialog>}
  </div>;
}
