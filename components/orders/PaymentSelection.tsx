'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, CreditCard } from 'lucide-react';
import { orderTotals } from '../../lib/bag';
import { formatPrice } from '../../lib/catalogue';
import { normalizeMobileMoneyPhone, type PaymentMethod } from '../../lib/checkout/model';
import { districtsFor, regions, wardsFor } from '../../lib/checkout/tanzania';
import type { Order } from '../../lib/orders/model';
import { useBag } from '../bag/BagProvider';
import { OrderSummary as BagSummary } from '../checkout/OrderSummary';
import { emptyPayment, PaymentOptions } from '../checkout/PaymentOptions';
import { useCheckoutDraft } from '../checkout/useCheckoutDraft';
import { OrderSummary } from './OrderSummary';

export function PaymentSelection() {
  const { items, ready } = useBag();
  const { draft, draftReady } = useCheckoutDraft();
  const totals = orderTotals(items);
  const district = districtsFor(draft.region).find(option => option.id === draft.district)?.label;
  const region = regions.find(option => option.id === draft.region)?.label;
  const ward = wardsFor(draft.region, draft.district).find(option => option.id === draft.ward)?.label;

  return <div className="shell checkout-shell post-page">
    <div className="post-heading"><h1>Payment</h1><p>Review your checkout details.</p></div>
    {!ready || !draftReady ? <p role="status">Loading your checkout…</p> : !items.length ? <div className="post-notice">
      <h2>Your bag is empty.</h2><p>Add a jersey before continuing to payment.</p><Link className="shopping-primary" href="/shop">Explore Jerseys</Link>
    </div> : <div className="post-split post-live-payment">
      <BagSummary items={items} totals={totals} delivery={{ status: 'pending' }} />
      <div className="post-stack">
        <section className="post-section">
          <h2>Contact and delivery</h2>
          {draft.firstName && draft.lastName && draft.phone
            ? <div className="post-address"><strong>{draft.firstName} {draft.lastName}</strong>
              <p>{draft.phone}{draft.email && ` · ${draft.email}`}</p>
              <p>{[draft.street, ward, district, region].filter(Boolean).join(', ')}</p></div>
            : <p>Your contact and address details can be entered at checkout.</p>}
        </section>
        <section className="post-section">
          <h2>Payment method</h2>
          <div className="checkout-option"><CreditCard size={20} aria-hidden="true" />
            <div><strong>Payments are unavailable</strong><p>Delivery charges and the final payable amount are pending.</p></div>
          </div>
        </section>
        <div className="post-actions">
          <Link className="shopping-primary" href="/checkout">Return to Checkout <ArrowRight size={17} aria-hidden="true" /></Link>
          <p className="post-muted">Your jerseys are still in your bag.</p>
        </div>
      </div>
    </div>}
  </div>;
}

export function PreviewPaymentSelection({ order, methods, contactPhone, authorizationHref }: {
  order: Order; methods: readonly PaymentMethod[]; contactPhone: string; authorizationHref: string;
}) {
  const [value, setValue] = useState(emptyPayment);
  const [submitted, setSubmitted] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const selected = methods.find(method => method.kind === value.kind);
  const normalized = normalizeMobileMoneyPhone(value.reuseContact ? contactPhone : value.phone);
  const issue = !selected ? { field: 'method', message: 'Choose a payment method.' } as const
    : selected.kind === 'mobile-money' && (!value.provider || !selected.providers.includes(value.provider))
      ? { field: 'provider', message: 'Choose a mobile money provider.' } as const
      : selected.kind === 'mobile-money' && !normalized
        ? { field: 'phone', message: 'Enter a valid Tanzanian mobile number.' } as const : undefined;

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (issue) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-checkout-error]')?.focus());
      return;
    }
    if (!value.reuseContact && normalized) setValue({ ...value, phone: normalized });
    setReviewed(true);
  }

  return <div className="post-split">
    <form className="post-stack" ref={form} onSubmit={review} noValidate>
      <section className="post-section">
        <h2>Contact and delivery</h2>
        <div className="post-meta">
          <div><span>Contact</span><strong>{order.contact.name}</strong><p>{order.contact.maskedPhone}</p></div>
          <div><span>{order.delivery.method}</span><strong>{order.delivery.maskedAddress.join(', ')}</strong></div>
        </div>
      </section>
      <section className="post-section">
        <h2>Payment method</h2>
        <PaymentOptions methods={methods} value={value} contactPhone={contactPhone} amount={order.pricing.total}
          error={submitted ? issue : undefined} update={next => { setValue(next); setReviewed(false); }} />
      </section>
      <div className="post-actions">
        <div className="checkout-action-total"><span>Sample payable amount</span><strong>{formatPrice(order.pricing.total)}</strong></div>
        <button type="submit" className="shopping-primary">Review Payment Details <ArrowRight size={17} aria-hidden="true" /></button>
        {reviewed && <div className="post-inline-note" role="status">
          Details validated for preview. <Link className="checkout-link" href={authorizationHref}>View authorization example</Link>
        </div>}
      </div>
    </form>
    <OrderSummary order={order} totalLabel="Sample payable amount" />
  </div>;
}
