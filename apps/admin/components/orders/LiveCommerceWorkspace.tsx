'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PageHeading } from '../catalogue/Controls';
import { callStaffApi } from '../../lib/auth/browser-client';
import { adminFeedback } from '../../lib/feedback';
import { formatPrice } from '../../lib/commerce';

type Item = {
  id: string;
  title: string;
  sku: string;
  size: string;
  quantity: number;
  shipmentId?: string;
  printing?: { name: string; number: string };
};
type Event = { id: string; kind: string; createdAt: string };
export type LiveRecord = {
  id: string;
  reference?: string;
  status: string;
  paymentState?: string;
  pickedAt?: string | null;
  exceptionNote?: string | null;
  disposition?: string | null;
  totalTzs?: number;
  createdAt?: string;
  order?: { reference: string };
  orderItem?: Item;
  location?: { name: string };
  items?: Item[];
  events?: Event[];
  contact?: { name: string; email: string; phone: string };
};
type Area = 'orders' | 'personalization' | 'fulfillment' | 'shipments' | 'returns';
const titles: Record<Area, string> = {
  orders: 'Orders',
  personalization: 'Personalization',
  fulfillment: 'Fulfillment',
  shipments: 'Shipments',
  returns: 'Returns',
};
const links: Partial<Record<Area, string>> = {
  orders: '/admin/orders/',
  fulfillment: '/admin/fulfillment/',
  personalization: '/admin/personalization/',
  shipments: '/admin/delivery/shipments/',
  returns: '/admin/orders/returns/',
};
const title = (row: LiveRecord) =>
  row.reference || row.order?.reference || row.orderItem?.title || 'Shipment';

export function LiveCommerceWorkspace({
  area,
  records,
  details = false,
  document,
  error,
}: {
  area: Area;
  records: LiveRecord[];
  details?: boolean;
  document?: boolean;
  error?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const [pending, setPending] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [disposition, setDisposition] = useState('quarantine');
  const row = details ? records[0] : undefined;

  async function command(path: string, body?: unknown) {
    setPending(true);
    setFeedback('');
    const result = await callStaffApi(path, { method: 'POST', body });
    if (result.ok) {
      adminFeedback.success('Changes saved', { id: `commerce-${area}` });
      setPicked([]);
      router.refresh();
    } else setFeedback(result.errorMessage || 'The update could not be saved.');
    setPending(false);
  }
  const button = (label: string, path: string, body?: unknown) => (
    <button
      type="button"
      className="catalog-button"
      disabled={pending}
      onClick={() => void command(path, body)}
    >
      {label}
    </button>
  );

  if (document && row)
    return (
      <div className="admin-panel catalog-section">
        <PageHeading title="Packing slip" description={title(row)} />
        <ul>
          {row.items?.map((item, index) => (
            <li key={item.id || index}>
              {item.title} · {item.sku} × {item.quantity}
            </li>
          ))}
        </ul>
        <button type="button" className="catalog-button" onClick={() => window.print()}>
          Print
        </button>
      </div>
    );

  return (
    <>
      <PageHeading
        title={row ? title(row) : titles[area]}
        actions={
          area === 'orders' &&
          !details && (
            <Link className="catalog-button" href="/admin/orders/drafts">
              Draft orders
            </Link>
          )
        }
        back={row ? { label: titles[area], href: links[area]!.replace(/\/$/, '') } : undefined}
      />
      {error && (
        <p className="catalog-feedback catalog-alert" role="alert">
          {error}
        </p>
      )}
      {feedback && (
        <p className="catalog-feedback catalog-alert" role="alert">
          {feedback}
        </p>
      )}
      {row ? (
        <div className="admin-panel catalog-section">
          <p>
            Status <strong>{row.status.replaceAll('_', ' ')}</strong>
          </p>
          {row.paymentState && (
            <p>
              Payment <strong>{row.paymentState}</strong>
            </p>
          )}
          {row.totalTzs !== undefined && (
            <p>
              Total <strong>{formatPrice(row.totalTzs)}</strong>
            </p>
          )}
          {row.location && (
            <p>
              Location <strong>{row.location.name}</strong>
            </p>
          )}
          {row.contact && (
            <p>
              {row.contact.name} · {row.contact.email} · {row.contact.phone}
            </p>
          )}
          {row.orderItem && (
            <p>
              {row.orderItem.title} × {row.orderItem.quantity}{' '}
              {row.orderItem.printing && (
                <strong>
                  {row.orderItem.printing.name} {row.orderItem.printing.number}
                </strong>
              )}
            </p>
          )}
          <ul>
            {row.items?.map((item, index) => (
              <li key={item.id || index}>
                {((area === 'orders' && row.status === 'confirmed' && !item.shipmentId) ||
                  ((area === 'fulfillment' || area === 'shipments') &&
                    row.status === 'picking' &&
                    !row.pickedAt)) && (
                  <input
                    type="checkbox"
                    aria-label={'Select ' + item.title}
                    checked={picked.includes(item.id)}
                    onChange={event =>
                      setPicked(current =>
                        event.target.checked
                          ? [...current, item.id]
                          : current.filter(id => id !== item.id),
                      )
                    }
                  />
                )}
                {item.title} · {item.sku} × {item.quantity}
              </li>
            ))}
          </ul>
          <div className="catalog-actions">
            {area === 'orders' &&
              row.status === 'pending_payment' &&
              button('Cancel order', '/admin/orders/' + row.id + '/cancel')}
            {area === 'orders' &&
              row.status === 'confirmed' &&
              picked.length > 0 &&
              button('Create fulfillment', '/admin/fulfillments', {
                orderId: row.id,
                itemIds: picked,
              })}
            {area === 'personalization' &&
              row.status !== 'passed' &&
              button('Assign to me', '/admin/personalization/jobs/' + row.id + '/assign')}
            {area === 'personalization' &&
              ['queued', 'rework'].includes(row.status) &&
              button('Start production', '/admin/personalization/jobs/' + row.id + '/start')}
            {area === 'personalization' &&
              row.status === 'in_production' &&
              button(
                'Submit for review',
                '/admin/personalization/jobs/' + row.id + '/submit-for-review',
              )}
            {area === 'personalization' && row.status === 'inspection' && (
              <>
                <input
                  aria-label="Inspection notes"
                  value={notes}
                  onChange={event => setNotes(event.target.value)}
                />
                {button('Pass inspection', '/admin/personalization/jobs/' + row.id + '/inspect', {
                  notes,
                })}
                {button('Request rework', '/admin/personalization/jobs/' + row.id + '/rework', {
                  notes,
                })}
              </>
            )}
            {(area === 'fulfillment' || area === 'shipments') && (
              <>
                <Link
                  className="catalog-button"
                  href={'/admin/fulfillment/' + row.id + '/packing-slip'}
                >
                  Packing slip
                </Link>
                {row.status === 'picking' &&
                  row.pickedAt &&
                  button('Mark packed', '/admin/fulfillments/' + row.id + '/pack')}
                {row.status === 'picking' &&
                  !row.pickedAt &&
                  !!row.items?.length &&
                  picked.length === row.items.length &&
                  button('Confirm picked items', '/admin/fulfillments/' + row.id + '/pick', {
                    itemIds: picked,
                  })}
                {row.status === 'packed' && (
                  <>
                    <input
                      aria-label="Carrier"
                      value={carrier}
                      onChange={event => setCarrier(event.target.value)}
                    />
                    <input
                      aria-label="Tracking reference"
                      value={tracking}
                      onChange={event => setTracking(event.target.value)}
                    />
                    {button('Dispatch', '/admin/fulfillments/' + row.id + '/dispatch', {
                      carrier,
                      tracking,
                    })}
                  </>
                )}
                {row.status === 'dispatched' && (
                  <>
                    {button('Confirm delivery', '/admin/shipments/' + row.id + '/confirm-delivery')}
                    <input
                      aria-label="Delivery exception"
                      value={notes}
                      onChange={event => setNotes(event.target.value)}
                    />
                    {button('Record delivery exception', '/admin/shipments/' + row.id + '/events', {
                      notes,
                    })}
                  </>
                )}
              </>
            )}
            {area === 'returns' && (
              <>
                {row.status === 'requested' && (
                  <>
                    {button('Approve', '/admin/returns/' + row.id + '/approve')}
                    {button('Reject', '/admin/returns/' + row.id + '/reject')}
                  </>
                )}
                {row.status === 'approved' &&
                  button('Record physical receipt', '/admin/returns/' + row.id + '/receive')}
                {row.status === 'received' && (
                  <>
                    <input
                      aria-label="Inspection notes"
                      value={notes}
                      onChange={event => setNotes(event.target.value)}
                    />
                    <select
                      aria-label="Inspection disposition"
                      value={disposition}
                      onChange={event => setDisposition(event.target.value)}
                    >
                      <option value="quarantine">Quarantine</option>
                      <option value="sellable">Sellable</option>
                      <option value="damaged">Damaged</option>
                      <option value="rework">Rework</option>
                    </select>
                    {button('Record inspection', '/admin/returns/' + row.id + '/inspect', {
                      notes,
                      disposition,
                    })}
                  </>
                )}
                {row.status === 'inspected' && (
                  <>
                    {row.disposition === 'sellable' &&
                      !row.orderItem?.printing &&
                      button('Restock inspected units', '/admin/returns/' + row.id + '/restock')}
                    {button('Close return', '/admin/returns/' + row.id + '/close')}
                  </>
                )}
                {['inspected', 'closed'].includes(row.status) &&
                  button('Request refund review', '/admin/returns/' + row.id + '/refund-review')}
              </>
            )}
          </div>
          {row.exceptionNote && <p>Delivery exception · {row.exceptionNote}</p>}
          {!!row.events?.length && (
            <>
              <h2>Timeline</h2>
              <ol>
                {row.events.map(event => (
                  <li key={event.id}>
                    {event.kind} ·{' '}
                    {new Date(event.createdAt).toLocaleString('en-TZ', {
                      timeZone: 'Africa/Dar_es_Salaam',
                    })}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      ) : details ? (
        <p>Record unavailable.</p>
      ) : (
        <section className="admin-panel catalog-table-panel">
          <label className="catalog-field">
            Search {titles[area].toLowerCase()}
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <div className="admin-table-scroll">
            <table className="admin-table catalog-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Status</th>
                  {area === 'orders' && (
                    <>
                      <th>Payment</th>
                      <th>Total</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {records
                  .filter(item => title(item).toLowerCase().includes(query.trim().toLowerCase()))
                  .map(item => (
                    <tr key={item.id}>
                      <th>
                        <Link href={links[area] + item.id}>{title(item)}</Link>
                      </th>
                      <td>{item.status.replaceAll('_', ' ')}</td>
                      {area === 'orders' && (
                        <>
                          <td>{item.paymentState}</td>
                          <td>{item.totalTzs === undefined ? '—' : formatPrice(item.totalTzs)}</td>
                        </>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!records.length && <p className="catalog-muted">No records yet.</p>}
        </section>
      )}
    </>
  );
}
