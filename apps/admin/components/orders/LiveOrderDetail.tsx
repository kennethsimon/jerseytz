'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { districtsFor, regions, wardsFor } from '@jerseytz/domain';
import { callStaffApi } from '../../lib/auth/browser-client';
import { formatPrice } from '../../lib/commerce';
import { ConfirmDialog, PageHeading, Section, Thumbnail } from '../catalogue/Controls';
import { BackendCatalogueContext } from '../catalogue/catalogue-context';
import { OrdersSubnav } from './OrdersShell';
import { OrderDetailLayout } from './OrderDetailLayout';

type ShipmentStatus = 'picking' | 'packed' | 'dispatched' | 'delivered';
export type LiveOrderDetailRecord = {
  id: string;
  reference: string;
  createdAt: string;
  draft?: { id: string } | null;
  status: 'pending_payment' | 'confirmed' | 'cancelled' | 'expired';
  paymentState: string;
  paymentReference: string | null;
  subtotalTzs: number;
  printingTzs: number;
  deliveryTzs: number;
  totalTzs: number;
  deliveryMethod: string;
  customerId: string | null;
  contact: { name: string; email: string; phone: string };
  destination: {
    street?: string;
    ward?: string;
    district?: string;
    region?: string;
    instructions?: string;
  } | null;
  location: { name: string };
  items: {
    id: string;
    title: string;
    sku: string;
    size: string;
    edition: string;
    image: string | null;
    quantity: number;
    unitPriceTzs: number;
    unitPrintingTzs: number;
    printing: { name: string; number: string } | null;
    reservation?: { status: string; expiresAt: string | null };
    printingJob?: { id: string; status: string } | null;
    shipmentId: string | null;
    shipment: { status: ShipmentStatus } | null;
  }[];
  shipments: {
    id?: string;
    status: ShipmentStatus;
    carrier: string | null;
    tracking: string | null;
  }[];
  events: { id: string; kind: string; createdAt: string; public: boolean }[];
};

const dateTime = new Intl.DateTimeFormat('en-TZ', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Dar_es_Salaam',
});
const orderLabels = {
  pending_payment: 'Pending payment',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};
const shipmentLabels = {
  picking: 'Picking',
  packed: 'Packed',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
};
const label = (value: string) => value.replaceAll('_', ' ');

export function LiveOrderDetail({
  order,
  asOf,
  canCancel,
  canCreateFulfillment,
  canViewFulfillment,
  canViewPrinting,
}: {
  order: LiveOrderDetailRecord;
  asOf: number;
  canCancel: boolean;
  canCreateFulfillment: boolean;
  canViewFulfillment: boolean;
  canViewPrinting: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const canAllocate = canCreateFulfillment && order.status === 'confirmed';
  const eligible = selected.filter(id =>
    order.items.some(item => item.id === id && !item.shipmentId),
  );
  const paid = order.paymentState === 'paid';
  const destination = order.destination;
  const region = destination?.region ?? '';
  const district = destination?.district ?? '';
  const destinationLabel = [
    destination?.street,
    wardsFor(region, district).find(place => place.id === destination?.ward)?.label ??
      destination?.ward,
    districtsFor(region).find(place => place.id === district)?.label ?? district,
    regions.find(place => place.id === region)?.label ?? region,
  ]
    .filter(Boolean)
    .join(', ');

  async function command(path: string, success: string, body?: unknown) {
    setPending(true);
    setFeedback(undefined);
    const result = await callStaffApi(path, { method: 'POST', body });
    setPending(false);
    setFeedback(
      result.ok
        ? { text: success }
        : { text: result.errorMessage || 'The order could not be updated.', error: true },
    );
    if (result.ok) {
      setSelected([]);
      setCancelOpen(false);
      router.refresh();
    }
  }

  return (
    <div className="inv-stack">
      <PageHeading
        title={`Order #${order.reference}`}
        description={`${dateTime.format(new Date(order.createdAt))} · ${order.draft ? 'Staff order' : 'Online storefront'}`}
        back={{ href: '/admin/orders', label: 'Orders' }}
        actions={
          <>
            {canAllocate && eligible.length > 0 && (
              <button
                className="catalog-button catalog-primary"
                type="button"
                disabled={pending}
                onClick={() =>
                  void command('/admin/fulfillments', 'Fulfillment created.', {
                    orderId: order.id,
                    itemIds: eligible,
                  })
                }
              >
                Create fulfillment
              </button>
            )}
            {canCancel && order.status === 'pending_payment' && (
              <button
                className="catalog-button catalog-text-danger"
                type="button"
                disabled={pending}
                onClick={() => setCancelOpen(true)}
              >
                Cancel order
              </button>
            )}
          </>
        }
      />
      <OrdersSubnav />
      {feedback && (
        <p
          className={`catalog-feedback${feedback.error ? ' catalog-alert' : ''}`}
          role={feedback.error ? 'alert' : 'status'}
        >
          {feedback.text}
        </p>
      )}
      <div className="ord-badge-row">
        <span
          className="admin-status"
          data-tone={order.status === 'confirmed' ? 'success' : 'neutral'}
        >
          <i aria-hidden="true" />
          {orderLabels[order.status]}
        </span>
        <span className="admin-status" data-tone={paid ? 'success' : 'warning'}>
          <i aria-hidden="true" />
          {paid ? 'Paid' : order.paymentState === 'unpaid' ? 'Unpaid' : label(order.paymentState)}
        </span>
        {!order.shipments.length && (
          <span className="admin-status" data-tone="neutral">
            <i aria-hidden="true" />
            Unfulfilled
          </span>
        )}
      </div>
      <OrderDetailLayout
        main={
          <>
            <Section
              title="Order items"
              description="Product snapshots recorded when this order was placed."
            >
              <div className="admin-table-scroll">
                <table className="admin-table catalog-table" style={{ minWidth: 620 }}>
                  <thead>
                    <tr>
                      <th>Jersey</th>
                      <th>Size / SKU</th>
                      <th className="inv-num">Qty</th>
                      <th className="inv-num">Reserved</th>
                      <th className="inv-num">Fulfilled</th>
                      <th className="inv-num">Unit price</th>
                      <th className="inv-num">Line total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map(item => {
                      const reserved =
                        item.reservation?.status === 'active' &&
                        (!item.reservation.expiresAt ||
                          Date.parse(item.reservation.expiresAt) > asOf);
                      const fulfilled =
                        item.shipment?.status === 'dispatched' ||
                        item.shipment?.status === 'delivered';
                      return (
                        <tr key={item.id}>
                          <th scope="row">
                            <div className="catalog-row-name">
                              {canAllocate && !item.shipmentId && (
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${item.title}, ${item.sku}`}
                                  checked={eligible.includes(item.id)}
                                  disabled={pending}
                                  onChange={event =>
                                    setSelected(existing =>
                                      event.target.checked
                                        ? [...existing, item.id]
                                        : existing.filter(id => id !== item.id),
                                    )
                                  }
                                />
                              )}
                              <BackendCatalogueContext.Provider value={true}>
                                <Thumbnail
                                  media={
                                    item.image?.startsWith('/catalogue-media/')
                                      ? {
                                          key: item.image.slice('/catalogue-media/'.length),
                                          alt: item.title,
                                        }
                                      : undefined
                                  }
                                  assets={[]}
                                />
                              </BackendCatalogueContext.Provider>
                              <span>
                                <strong>{item.title}</strong>
                                <small>{item.edition}</small>
                                {item.printing && (
                                  <small>
                                    Print: {item.printing.name} #{item.printing.number} (+
                                    {formatPrice(item.unitPrintingTzs)})
                                  </small>
                                )}
                                {item.printingJob && (
                                  <small>
                                    {canViewPrinting ? (
                                      <Link
                                        className="catalog-link"
                                        href={`/admin/personalization/${item.printingJob.id}`}
                                      >
                                        {label(item.printingJob.status)}
                                      </Link>
                                    ) : (
                                      label(item.printingJob.status)
                                    )}
                                  </small>
                                )}
                              </span>
                            </div>
                          </th>
                          <td>
                            {item.size}
                            <br />
                            <code>{item.sku}</code>
                          </td>
                          <td className="inv-num">{item.quantity}</td>
                          <td className="inv-num">
                            {item.reservation ? (reserved ? item.quantity : 0) : '—'}
                          </td>
                          <td className="inv-num">{fulfilled ? item.quantity : 0}</td>
                          <td className="inv-num">{formatPrice(item.unitPriceTzs)}</td>
                          <td className="inv-num">
                            <strong>
                              {formatPrice(
                                (item.unitPriceTzs + item.unitPrintingTzs) * item.quantity,
                              )}
                            </strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Section>
            <Section title="Financial summary">
              <div className="ord-fin">
                <div>
                  <span>Merchandise subtotal</span>
                  <span>{formatPrice(order.subtotalTzs)}</span>
                </div>
                <div>
                  <span>Personalization fees</span>
                  <span>{formatPrice(order.printingTzs)}</span>
                </div>
                <div>
                  <span>Delivery charge</span>
                  <span>{formatPrice(order.deliveryTzs)}</span>
                </div>
                <div className="ord-fin-total">
                  <span>Order total</span>
                  <span>{formatPrice(order.totalTzs)}</span>
                </div>
                {order.paymentReference && (
                  <div>
                    <span>Payment reference</span>
                    <code>{order.paymentReference}</code>
                  </div>
                )}
              </div>
            </Section>
            <Section
              title="Order timeline"
              description="Chronological audit trail of order events."
            >
              <ul className="ord-timeline">
                {order.events.map(event => (
                  <li key={event.id}>
                    <span className="ord-dot" aria-hidden="true" />
                    <div>
                      <strong>{label(event.kind)}</strong>
                      <small>
                        {dateTime.format(new Date(event.createdAt))} ·{' '}
                        {event.public ? 'Customer-visible' : 'Internal'}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          </>
        }
        sidebar={
          <>
            <Section title="Customer">
              <dl className="inv-dl" style={{ gridTemplateColumns: '1fr' }}>
                <div>
                  <dt>Name</dt>
                  <dd>
                    {order.contact.name} {!order.customerId && !order.draft && '(Guest)'}
                  </dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{order.contact.phone}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{order.contact.email}</dd>
                </div>
              </dl>
            </Section>
            <Section title="Delivery information">
              <dl className="inv-dl" style={{ gridTemplateColumns: '1fr' }}>
                <div>
                  <dt>Method</dt>
                  <dd>{order.deliveryMethod}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{order.location.name}</dd>
                </div>
                {destination && (
                  <div>
                    <dt>Destination</dt>
                    <dd>{destinationLabel || '—'}</dd>
                  </div>
                )}
                {destination?.instructions && (
                  <div>
                    <dt>Instructions</dt>
                    <dd>{destination.instructions}</dd>
                  </div>
                )}
              </dl>
            </Section>
            {order.shipments.length > 0 && (
              <Section title="Shipments">
                {order.shipments.map((shipment, index) => (
                  <div className="ord-note" key={shipment.id || index}>
                    {shipment.id && canViewFulfillment ? (
                      <Link className="catalog-link" href={`/admin/fulfillment/${shipment.id}`}>
                        {shipmentLabels[shipment.status]}
                      </Link>
                    ) : (
                      shipmentLabels[shipment.status]
                    )}
                    {shipment.carrier && <small>{shipment.carrier}</small>}
                    {shipment.tracking && <small>{shipment.tracking}</small>}
                    {shipment.id && canViewFulfillment && (
                      <small>
                        <Link
                          className="catalog-link"
                          href={`/admin/fulfillment/${shipment.id}/packing-slip`}
                        >
                          Packing slip
                        </Link>
                      </small>
                    )}
                  </div>
                ))}
              </Section>
            )}
          </>
        }
      />
      {cancelOpen && (
        <ConfirmDialog
          title={`Cancel order #${order.reference}?`}
          action="Confirm cancellation"
          danger
          cancel={() => setCancelOpen(false)}
          pending={pending}
          confirm={() => command(`/admin/orders/${order.id}/cancel`, 'Order cancelled.')}
        >
          <p>Cancelling this unpaid order releases its reserved stock.</p>
          {feedback?.error && <p role="alert">{feedback.text}</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}
