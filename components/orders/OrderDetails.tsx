import Link from 'next/link';
import { ArrowRight, Check, Package, Truck } from 'lucide-react';
import type { Order } from '../../lib/orders/model';
import { formatOrderDate, majorStages, orderLabels, paymentStatusLabels, stageLabels } from '../../lib/orders/tracking';
import { OrderSummary } from './OrderSummary';

function OrderFacts({ order, tracking = false }: { order: Order; tracking?: boolean }) {
  return <section className="post-section">
    <h2>{tracking ? 'Delivery details' : 'Order details'}</h2>
    <dl className="post-facts">
      <div><dt>Order reference</dt><dd>{order.reference}</dd></div>
      <div><dt>Order date</dt><dd><time dateTime={order.createdAt}>{formatOrderDate(order.createdAt)}</time></dd></div>
      <div><dt>Order status</dt><dd>{orderLabels[order.status]}</dd></div>
      <div><dt>Payment status</dt><dd>{paymentStatusLabels[order.payment]}</dd></div>
      <div><dt>Delivery method</dt><dd>{order.delivery.method}</dd></div>
      {order.delivery.maskedAddress.length > 0 && <div><dt>Destination</dt><dd>{order.delivery.maskedAddress.join(', ')}</dd></div>}
      {order.delivery.estimatedDate && <div><dt>Estimated delivery</dt><dd><time dateTime={order.delivery.estimatedDate}>{formatOrderDate(order.delivery.estimatedDate)}</time></dd></div>}
      {order.delivery.trackingNumber && <div><dt>Shipment tracking</dt><dd>{order.delivery.trackingNumber}</dd></div>}
    </dl>
  </section>;
}

export function OrderConfirmation({ order, trackingHref }: { order: Order; trackingHref: string }) {
  const confirmed = ['confirmed', 'processing', 'completed'].includes(order.status) && order.payment === 'paid';
  const Icon = confirmed ? Check : Package;
  const heading = confirmed ? 'You’re matchday ready.'
    : order.status === 'cancelled' ? 'Your order was cancelled.'
    : order.status === 'pending-payment' ? 'Your order is pending.' : 'Your order details.';
  return <>
    <div className="post-heading post-order-heading">
      <div className="post-state-icon"><Icon size={26} strokeWidth={1.6} aria-hidden="true" /></div>
      <h1>{heading}</h1>
      <p>{confirmed ? 'Thank you for shopping with JerseyTZ. Your order is confirmed.' : `Order status · ${orderLabels[order.status]}`}</p>
    </div>
    <div className="post-split">
      <div className="post-stack">
        <OrderFacts order={order} />
        <div className="post-actions">
          <Link className="shopping-primary" href={trackingHref}>Track your order <ArrowRight size={17} aria-hidden="true" /></Link>
          <Link className="checkout-link" href="/shop">Continue Shopping</Link>
        </div>
      </div>
      <OrderSummary order={order} title="Your jerseys" />
    </div>
  </>;
}

export function Timeline({ order }: { order: Order }) {
  const latest = order.timeline.at(-1)?.stage;
  const activity = new Map(order.timeline.map(event => [event.stage, event]));
  const stages = [...new Set([...order.plannedStages, ...activity.keys()])];
  return <section className="post-section post-timeline">
    <h2>Fulfillment timeline</h2>
    {stages.length > 0 && <ol className="post-progress">
      {stages.map(stage => {
        const event = activity.get(stage);
        return <li key={stage} aria-current={stage === latest ? 'step' : undefined}
          data-complete={!!event || undefined} data-minor={!majorStages.has(stage) && stage !== latest || undefined}>
          <span className="post-progress-dot" aria-hidden="true"></span>
          <span>{stageLabels[stage]}
            <small>{stage === latest ? 'Current' : event ? 'Complete' : 'Upcoming'}
              {event?.at && <time className="post-progress-date" dateTime={event.at}> · {formatOrderDate(event.at, true)}</time>}
            </small>
          </span>
        </li>;
      })}
    </ol>}
    {order.timeline.length > 0 ? <div className="post-history">
      <h3>Activity</h3>
      <ol>{[...order.timeline].reverse().map(({ stage, at }, index) => <li key={`${stage}-${index}`}>
        <strong>{stageLabels[stage]}</strong>
        {at && <time dateTime={at}>{formatOrderDate(at, true)}</time>}
      </li>)}</ol>
    </div> : <p>Activity will appear here as your order progresses.</p>}
  </section>;
}

export function OrderTracking({ order }: { order: Order }) {
  return <>
    <div className="post-heading post-order-heading">
      <div className="post-state-icon"><Truck size={25} strokeWidth={1.6} aria-hidden="true" /></div>
      <h1>{stageLabels[order.fulfillment]}</h1>
      <p>Order {order.reference}</p>
    </div>
    <div className="post-split">
      <div className="post-stack">
        <Timeline order={order} />
        <OrderFacts order={order} tracking />
        <Link className="checkout-link" href="#checkout-support">Order support</Link>
      </div>
      <OrderSummary order={order} title="Your jerseys" />
    </div>
  </>;
}
