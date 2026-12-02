'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { commerceApi } from '../../lib/commerce-api';
import Link from 'next/link';
import { ArrowRight, Truck } from 'lucide-react';
import { accountOrderHref } from '../../lib/account/routes';
import type { AccountOrder } from '../../lib/account/model';
import {
  formatOrderDate,
  orderLabels,
  paymentStatusLabels,
  stageLabels,
} from '../../lib/orders/tracking';
import { Timeline } from '../orders/OrderDetails';
import { OrderLines, OrderPriceBreakdown } from '../orders/OrderSummary';

export function AccountOrderDetail({
  order,
  tracking,
  preview,
}: {
  order: AccountOrder;
  tracking: boolean;
  preview: boolean;
}) {
  const [cancelState, setCancelState] = useState<'idle' | 'confirm' | 'pending'>('idle');
  const [error, setError] = useState('');
  const router = useRouter();
  async function cancel() {
    setError('');
    setCancelState('pending');
    try {
      await commerceApi('account/orders/' + order.liveOrderId + '/cancel', 'POST');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not cancel this order.');
    } finally {
      setCancelState('idle');
    }
  }
  const deliveryStatus =
    order.status === 'cancelled' ? 'Cancelled' : stageLabels[order.fulfillment];
  const estimatedDate = order.shipment?.estimatedDate ?? order.delivery.estimatedDate;
  const trackingReference = order.shipment?.trackingReference ?? order.delivery.trackingNumber;
  const recipientAddress = order.deliveryAddress ?? order.delivery.maskedAddress;
  const canTrack = order.status !== 'cancelled' && order.status !== 'pending-payment';
  const receipt =
    !preview && order.receiptHref && /^\/account\/receipts\/[A-Za-z0-9-]+$/.test(order.receiptHref)
      ? order.receiptHref
      : undefined;

  return (
    <>
      <div className="account-detail-lead">
        <div>
          <h2>{order.reference}</h2>
          <p>
            Placed <time dateTime={order.createdAt}>{formatOrderDate(order.createdAt)}</time>
          </p>
        </div>
        {!tracking && canTrack && (
          <Link
            className="shopping-primary"
            href={accountOrderHref(order.reference, preview, true)}
          >
            Track Order <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
        {tracking && (
          <Link className="account-text" href={accountOrderHref(order.reference, preview)}>
            Back to Order
          </Link>
        )}
      </div>
      <dl className="account-detail-status">
        <div>
          <dt>Order status</dt>
          <dd>{orderLabels[order.status]}</dd>
        </div>
        <div>
          <dt>Payment status</dt>
          <dd>{paymentStatusLabels[order.payment]}</dd>
        </div>
        <div>
          <dt>Delivery status</dt>
          <dd>{deliveryStatus}</dd>
        </div>
      </dl>
      <div className="account-detail-grid">
        <div>
          {tracking &&
            (order.timeline.length > 0 && canTrack ? (
              <div className="account-timeline">
                <Timeline order={order} />
              </div>
            ) : (
              <div className="account-empty">
                <Truck size={25} strokeWidth={1.55} aria-hidden="true" />
                <h3>No tracking information</h3>
                <p>
                  {order.status === 'cancelled'
                    ? 'This order was cancelled.'
                    : 'Tracking will appear here when delivery updates are available.'}
                </p>
              </div>
            ))}
          <section className="account-section account-detail-products">
            <h2>Purchased jerseys</h2>
            <OrderLines items={order.items} detailed={!tracking} />
          </section>
        </div>
        <aside className="account-detail-aside">
          {!tracking && (
            <section className="account-summary">
              <h2>Order summary</h2>
              <OrderPriceBreakdown pricing={order.pricing} />
            </section>
          )}
          <section className="account-section">
            <h2>Delivery details</h2>
            <p>{order.delivery.method}</p>
            {recipientAddress.length > 0 && <p>{recipientAddress.join(', ')}</p>}
            {order.shipment?.courier && <p>Courier · {order.shipment.courier}</p>}
            {trackingReference && <p>Tracking reference · {trackingReference}</p>}
            {estimatedDate && (
              <p>
                Estimated delivery ·{' '}
                <time dateTime={estimatedDate}>{formatOrderDate(estimatedDate)}</time>
              </p>
            )}
          </section>
          {!tracking && (
            <section className="account-section">
              <h2>Contact and payment</h2>
              <p>{order.contact.name}</p>
              {order.contact.maskedPhone && <p>{order.contact.maskedPhone}</p>}
              {order.contact.maskedEmail && <p>{order.contact.maskedEmail}</p>}
              {order.paymentMethod && <p>Payment method · {order.paymentMethod}</p>}
            </section>
          )}
          {error && <p role="alert">{error}</p>}
          {!tracking && !preview && order.liveOrderId && order.status === 'pending-payment' && (
            <div className="account-detail-actions">
              {cancelState === 'idle' ? (
                <button
                  type="button"
                  className="account-text"
                  onClick={() => setCancelState('confirm')}
                >
                  Cancel unpaid order
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="account-text"
                    onClick={() => void cancel()}
                    disabled={cancelState === 'pending'}
                  >
                    Confirm cancellation
                  </button>
                  <button
                    type="button"
                    className="account-text"
                    onClick={() => setCancelState('idle')}
                    disabled={cancelState === 'pending'}
                  >
                    Keep order
                  </button>
                </>
              )}
            </div>
          )}
          <div className="account-detail-actions">
            <Link className="account-text" href="/contact">
              Contact Support
            </Link>
            {receipt && (
              <a className="account-text" href={receipt}>
                Download Receipt
              </a>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
