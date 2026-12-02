'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { districtsFor, regions, wardsFor } from '@jerseytz/domain';
import { callStaffApi } from '../../lib/auth/browser-client';
import { Field, PageHeading, Section } from '../catalogue/Controls';

type Variant = { id: string; name: string; sku: string; size: string };
type Draft = { id: string; source: string; contact: { name: string }; orderId: string | null };
type Rate = { id: string; name: string; amountTzs: number; region: string; district: string };
type Pickup = { id: string; name: string };
export function LiveDraftOrders({
  drafts,
  variants,
  rates,
  pickups,
}: {
  drafts?: Draft[];
  variants: Variant[];
  rates: Rate[];
  pickups: Pickup[];
}) {
  const [region, setRegion] = useState('');
  const [district, setDistrict] = useState('');
  const [pickup, setPickup] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const keys = useRef(new Map<string, string>());
  const router = useRouter();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const guest = { name: text('name'), email: text('email'), phone: text('phone') };
    setPending(true);
    const printName = text('printingName');
    const printNumber = text('printingNumber');
    const result = await callStaffApi('/admin/orders/drafts', {
      method: 'POST',
      body: {
        source: text('source'),
        contact: guest,
        customerId: text('customerId') || undefined,
        items: [
          {
            variantId: text('variant'),
            quantity: Number(text('quantity')),
            ...((printName || printNumber) && {
              printing: { mode: 'custom', name: printName, number: printNumber },
            }),
          },
        ],
        selection: pickup
          ? { version: 0, pickupId: text('method') }
          : {
              version: 0,
              rateId: text('method'),
              destination: { region, district, ward: text('ward'), street: text('street') },
            },
      },
    });
    setPending(false);
    if (result.ok) router.push('/admin/orders/drafts');
    else setMessage(result.errorMessage || 'Could not save the draft.');
  }

  async function command(id: string, operation: 'convert' | 'archive') {
    setPending(true);
    const path = '/admin/orders/drafts/' + id;
    if (!keys.current.has(id)) keys.current.set(id, crypto.randomUUID());
    const result = await callStaffApi<{ id: string }>(
      operation === 'convert' ? path + '/convert' : path,
      {
        method: operation === 'convert' ? 'POST' : 'DELETE',
        idempotencyKey: keys.current.get(id),
      },
    );
    setPending(false);
    if (!result.ok) setMessage(result.errorMessage || 'The draft was not updated.');
    else if (operation === 'convert') router.push('/admin/orders/' + result.data?.id);
    else router.refresh();
  }

  return (
    <>
      <PageHeading
        title={drafts ? 'Draft orders' : 'Create order draft'}
        back={{ label: 'Orders', href: '/admin/orders' }}
        actions={
          drafts && (
            <Link className="catalog-button catalog-primary" href="/admin/orders/new">
              New draft
            </Link>
          )
        }
      />
      {message && (
        <p role="alert" className="catalog-feedback catalog-alert">
          {message}
        </p>
      )}
      {drafts ? (
        <Section title="Open drafts">
          {drafts.length === 0 && <p>No drafts yet.</p>}
          {drafts.map(draft => (
            <div className="catalog-picker-row" key={draft.id}>
              <span>
                <strong>{draft.contact.name}</strong>
                <small>{draft.source.replaceAll('_', ' ')}</small>
              </span>
              {draft.orderId ? (
                <Link href={'/admin/orders/' + draft.orderId}>Open order</Link>
              ) : (
                <>
                  <button
                    className="catalog-button"
                    type="button"
                    disabled={pending}
                    onClick={() => void command(draft.id, 'convert')}
                  >
                    Convert to pending order
                  </button>
                  <button
                    className="catalog-button"
                    type="button"
                    disabled={pending}
                    onClick={() => void command(draft.id, 'archive')}
                  >
                    Archive draft
                  </button>
                </>
              )}
            </div>
          ))}
        </Section>
      ) : (
        <form onSubmit={event => void save(event)}>
          <Section title="Customer and source">
            <Field label="Order source">
              <select name="source">
                {['whatsapp', 'instagram', 'phone', 'walk_in', 'other'].map(value => (
                  <option key={value} value={value}>
                    {value.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Customer ID (optional)">
              <input name="customerId" />
            </Field>
            <Field label="Customer name">
              <input name="name" required />
            </Field>
            <Field label="Email">
              <input name="email" type="email" required />
            </Field>
            <Field label="Phone">
              <input name="phone" type="tel" required />
            </Field>
          </Section>
          <Section title="Jersey">
            <Field label="Variant">
              <select name="variant" required>
                <option value="">Select a variant</option>
                {variants.map(variant => (
                  <option value={variant.id} key={variant.id}>
                    {variant.name} · {variant.size} · {variant.sku}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Quantity">
              <input type="number" name="quantity" min="1" max="10" defaultValue="1" required />
            </Field>
            <Field label="Print name (optional)">
              <input name="printingName" maxLength={24} />
            </Field>
            <Field label="Print number (optional)">
              <input name="printingNumber" maxLength={3} />
            </Field>
          </Section>
          <Section title="Delivery">
            <label>
              <input
                type="checkbox"
                checked={pickup}
                onChange={event => setPickup(event.target.checked)}
              />{' '}
              Store pickup
            </label>
            {!pickup && (
              <>
                <Field label="Region">
                  <select
                    value={region}
                    onChange={event => {
                      setRegion(event.target.value);
                      setDistrict('');
                    }}
                    required
                  >
                    <option value="">Select region</option>
                    {regions.map(place => (
                      <option key={place.id} value={place.id}>
                        {place.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="District">
                  <select
                    value={district}
                    onChange={event => setDistrict(event.target.value)}
                    required
                  >
                    <option value="">Select district</option>
                    {districtsFor(region).map(place => (
                      <option key={place.id} value={place.id}>
                        {place.label}
                      </option>
                    ))}
                  </select>
                </Field>
                {wardsFor(region, district).length > 0 && (
                  <Field label="Ward">
                    <select name="ward" required>
                      <option value="">Select ward</option>
                      {wardsFor(region, district).map(place => (
                        <option key={place.id} value={place.id}>
                          {place.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <Field label="Street">
                  <input name="street" required />
                </Field>
              </>
            )}
            <Field label={pickup ? 'Pickup location' : 'Delivery rate'}>
              <select name="method" key={String(pickup) + district} required>
                <option value="">Select an option</option>
                {(pickup
                  ? pickups
                  : rates.filter(
                      rate =>
                        rate.region === region && (!rate.district || rate.district === district),
                    )
                ).map(method => (
                  <option key={method.id} value={method.id}>
                    {method.name}
                  </option>
                ))}
              </select>
            </Field>
          </Section>
          <button type="submit" className="catalog-button catalog-primary" disabled={pending}>
            Save draft
          </button>
        </form>
      )}
    </>
  );
}
