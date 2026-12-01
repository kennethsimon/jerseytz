'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { orderTotals } from '../../lib/bag';
import { formatPrice } from '../../lib/catalogue';
import {
  checkoutConfiguration,
  normalizeMobileMoneyPhone,
  paymentLabels,
  quoteDelivery,
  validateDraft,
  type CheckoutConfiguration,
  type PaymentMethod,
} from '../../lib/checkout/model';
import { districtsFor, regions, wardsFor } from '../../lib/checkout/tanzania';
import type { Order } from '../../lib/orders/model';
import { useBag } from '../bag/BagProvider';
import { OrderSummary as BagSummary } from '../checkout/OrderSummary';
import { emptyPayment, PaymentOptions } from '../checkout/PaymentOptions';
import { resetCheckoutSession, useCheckoutDraft } from '../checkout/useCheckoutDraft';
import { OrderSummary } from './OrderSummary';

type SimStage = 'idle' | 'initiating' | 'authorizing' | 'verifying';

export function PaymentSelection({ configuration = checkoutConfiguration }: { configuration?: CheckoutConfiguration }) {
  const { items, ready, discountCode, discountEval, clear } = useBag();
  const { draft, methodId: savedMethodId, setMethodId, payment, setPayment, draftReady } = useCheckoutDraft();
  const [submitted, setSubmitted] = useState(false);
  const [simOutcome, setSimOutcome] = useState<'success' | 'failed'>('success');
  const [stage, setStage] = useState<SimStage>('idle');
  const [apiError, setApiError] = useState<string | null>(null);
  const [existingOrderId, setExistingOrderId] = useState<string | undefined>();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);

  const activeMethodId = savedMethodId || (configuration.delivery[0]?.id ?? '');
  const deliveryMethod = configuration.delivery.find(m => m.id === activeMethodId) ?? configuration.delivery[0];
  const requiresAddress = deliveryMethod?.kind !== 'pickup';
  const baseSubtotal = orderTotals(items).subtotal;
  const rawDelivery = quoteDelivery(deliveryMethod, draft, baseSubtotal);
  const hasFreeDeliveryPromo = !!discountEval?.applied.some(a => a.type === 'free-delivery');
  const delivery = rawDelivery.status === 'quoted' && hasFreeDeliveryPromo
    ? { ...rawDelivery, amount: 0 }
    : rawDelivery;
  const totals = orderTotals(items, {
    discount: discountEval?.merchandiseDiscount ?? 0,
    delivery: delivery.status === 'quoted' ? delivery.amount : undefined,
  });

  const district = districtsFor(draft.region).find(option => option.id === draft.district)?.label;
  const region = regions.find(option => option.id === draft.region)?.label;
  const ward = wardsFor(draft.region, draft.district).find(option => option.id === draft.ward)?.label;

  const draftValidation = validateDraft(draft, requiresAddress);
  const missingDetails = Object.keys(draftValidation).length > 0 || delivery.status !== 'quoted';

  const selectedPayment = configuration.payments.find(option => option.kind === payment.kind);
  const walletPhone = normalizeMobileMoneyPhone(payment.reuseContact ? draft.phone : payment.phone);
  const paymentIssue = !selectedPayment ? { field: 'method', message: 'Choose a payment method.' } as const
    : selectedPayment.kind === 'mobile-money' && (!payment.provider || !selectedPayment.providers.includes(payment.provider))
      ? { field: 'provider', message: 'Choose a mobile money provider.' } as const
      : selectedPayment.kind === 'mobile-money' && !walletPhone
        ? { field: 'phone', message: 'Enter a valid Tanzanian mobile money number.' } as const : undefined;

  async function submitSimulatedPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stage !== 'idle' || missingDetails) return;
    setSubmitted(true);
    setApiError(null);

    if (paymentIssue) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-checkout-error]')?.focus());
      return;
    }

    try {
      setStage('initiating');
      await new Promise(resolve => setTimeout(resolve, 450));
      setStage('authorizing');
      await new Promise(resolve => setTimeout(resolve, 650));
      setStage('verifying');

      const response = await fetch('/api/checkout/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          existingOrderId,
          draft,
          deliveryMethodId: deliveryMethod?.id,
          discountCode: discountCode || undefined,
          payment,
          outcome: simOutcome,
          items: items.map(item => ({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
            ...(item.personalization ? { personalization: { name: item.personalization.name, number: item.personalization.number } } : {}),
          })),
        }),
      });

      const data = await response.json().catch(() => ({})) as {
        ok?: boolean;
        orderId?: string;
        reference?: string;
        trackingToken?: string;
        error?: string;
      };

      if (data.orderId) setExistingOrderId(data.orderId);

      if (!response.ok || !data.ok || !data.reference) {
        setStage('idle');
        setApiError(data.error ?? 'Simulated payment did not complete. Please review and retry.');
        return;
      }

      clear();
      resetCheckoutSession();
      const tokenParam = data.trackingToken ? `?token=${encodeURIComponent(data.trackingToken)}` : '';
      router.push(`/order/confirmation/${encodeURIComponent(data.reference)}${tokenParam}`);
    } catch {
      setStage('idle');
      setApiError('Network error while simulating payment. Please try again.');
    }
  }

  const stageLabel = stage === 'initiating'
    ? 'Initiating simulated payment request…'
    : stage === 'authorizing'
      ? (payment.kind === 'mobile-money' && payment.provider
          ? `Simulating ${paymentLabels[payment.provider]} prompt authorization…`
          : 'Simulating card issuer authorization…')
      : stage === 'verifying'
        ? 'Confirming payment & creating order…'
        : null;

  return <div className="shell checkout-shell post-page">
    <div className="post-preview" role="status">
      <p><strong>Simulated Payment Mode</strong> <span>No real charge is made. Orders and transactions are saved locally until live gateway integration.</span></p>
    </div>
    <div className="post-heading"><h1>Payment</h1><p>Confirm your delivery quote and complete a simulated payment.</p></div>
    {!ready || !draftReady ? <p role="status">Loading your checkout…</p> : !items.length ? <div className="post-notice">
      <h2>Your bag is empty.</h2><p>Add a jersey before continuing to payment.</p><Link className="shopping-primary" href="/shop">Explore Jerseys</Link>
    </div> : missingDetails ? <div className="post-split post-live-payment">
      <BagSummary items={items} totals={totals} delivery={delivery} />
      <div className="post-stack">
        <section className="post-section">
          <h2>Complete delivery details first</h2>
          <p>Enter your Tanzanian contact number and delivery address on the checkout screen so we can calculate your exact delivery rate.</p>
        </section>
        <div className="post-actions">
          <Link className="shopping-primary" href="/checkout">Return to Checkout <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
      </div>
    </div> : <div className="post-split post-live-payment">
      <BagSummary items={items} totals={totals} delivery={delivery} />
      <form className="post-stack" ref={form} onSubmit={submitSimulatedPayment} noValidate>
        <section className="post-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
            <h2>Contact and delivery</h2>
            <Link className="checkout-link" href="/checkout">Edit details</Link>
          </div>
          <div className="post-meta">
            <div>
              <span>Contact</span>
              <strong>{draft.firstName} {draft.lastName}</strong>
              <p>{draft.phone}{draft.email && ` · ${draft.email}`}</p>
            </div>
            <div>
              <span>{deliveryMethod?.label ?? 'Delivery'}</span>
              <strong>{requiresAddress ? [draft.street, ward, district, region].filter(Boolean).join(', ') : (deliveryMethod?.kind === 'pickup' ? deliveryMethod.address : 'Store pickup')}</strong>
              {delivery.status === 'quoted' && <p>{delivery.amount === 0 ? 'Free delivery' : formatPrice(delivery.amount)}{delivery.estimate ? ` · ${delivery.estimate}` : ''}</p>}
            </div>
          </div>
          {configuration.delivery.length > 1 && <div style={{ marginTop: 14 }}>
            <fieldset className="checkout-methods">
              <legend className="shopping-sr-only">Switch delivery speed</legend>
              {configuration.delivery.map(opt => {
                const optQuote = quoteDelivery(opt, draft, baseSubtotal);
                if (optQuote.status === 'unsupported') return null;
                return <label key={opt.id} className="checkout-option checkout-radio">
                  <input type="radio" name="payment-delivery-speed" checked={deliveryMethod?.id === opt.id}
                    disabled={stage !== 'idle'} onChange={() => setMethodId(opt.id)} />
                  <span>
                    <strong>{opt.label}</strong>
                    {optQuote.status === 'quoted' && <small>{optQuote.amount === 0 ? 'Free' : formatPrice(optQuote.amount)}{optQuote.estimate ? ` · ${optQuote.estimate}` : ''}</small>}
                  </span>
                </label>;
              })}
            </fieldset>
          </div>}
        </section>

        <section className="post-section">
          <h2>Payment method</h2>
          <PaymentOptions
            methods={configuration.payments}
            value={payment}
            update={next => { setPayment(next); setApiError(null); }}
            contactPhone={draft.phone}
            amount={totals.total}
            error={submitted ? paymentIssue : undefined}
          />
        </section>

        <section className="post-section">
          <h2>Simulation outcome</h2>
          <fieldset className="checkout-methods">
            <legend className="shopping-sr-only">Choose simulated gateway outcome</legend>
            <label className="checkout-option checkout-radio">
              <input type="radio" name="sim-outcome" checked={simOutcome === 'success'} disabled={stage !== 'idle'}
                onChange={() => { setSimOutcome('success'); setApiError(null); }} />
              <CheckCircle2 size={18} aria-hidden="true" />
              <span><strong>Simulate approved payment</strong><small>Marks payment successful, reserves stock, and opens your Order Confirmation</small></span>
            </label>
            <label className="checkout-option checkout-radio">
              <input type="radio" name="sim-outcome" checked={simOutcome === 'failed'} disabled={stage !== 'idle'}
                onChange={() => { setSimOutcome('failed'); setApiError(null); }} />
              <ShieldAlert size={18} aria-hidden="true" />
              <span><strong>Simulate declined payment</strong><small>Records a failed payment attempt so you can test retrying without duplicate orders</small></span>
            </label>
          </fieldset>
        </section>

        {apiError && <p className="checkout-alert" role="alert">{apiError}</p>}
        {stageLabel && <div className="post-inline-note" role="status" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Loader2 size={16} className="post-spin-inline" style={{ animation: 'post-spin 1.1s linear infinite' }} aria-hidden="true" />
          <span>{stageLabel}</span>
        </div>}

        <div className="post-actions">
          <div className="checkout-action-total"><span>Total payable</span><strong>{formatPrice(totals.total)}</strong></div>
          <button type="submit" className="shopping-primary" disabled={stage !== 'idle'}>
            {stage !== 'idle' ? 'Processing Simulated Payment…' : `Pay ${formatPrice(totals.total)} (Simulated)`}
            <ArrowRight size={17} aria-hidden="true" />
          </button>
          <p className="post-muted">Sandbox simulation — live Selcom / Snippe / AzamPay integration will replace this step.</p>
        </div>
      </form>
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
