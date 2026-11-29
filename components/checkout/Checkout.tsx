'use client';

import { useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, ShoppingBag, Truck } from 'lucide-react';
import { bagItemKey, orderTotals, variantCapacity } from '../../lib/bag';
import { formatPrice } from '../../lib/catalogue';
import {
  checkoutConfiguration, normalizeMobileMoneyPhone, normalizeTanzaniaPhone, quoteDelivery, validateDraft,
  type CheckoutConfiguration, type Draft, type DraftErrors,
} from '../../lib/checkout/model';
import { districtsFor, regions, wardsFor } from '../../lib/checkout/tanzania';
import { useBag } from '../bag/BagProvider';
import { DraftField } from './DraftField';
import { LocationField } from './LocationField';
import { OrderSummary } from './OrderSummary';
import { emptyPayment, PaymentOptions } from './PaymentOptions';
import { useCheckoutDraft } from './useCheckoutDraft';

export function Checkout({ configuration = checkoutConfiguration }: { configuration?: CheckoutConfiguration }) {
  const { items, ready, unavailable } = useBag();
  const { draft, change, draftReady } = useCheckoutDraft();
  const [methodId, setMethodId] = useState(configuration.delivery.length === 1 ? configuration.delivery[0].id : '');
  const [payment, setPayment] = useState(emptyPayment);
  const [submitted, setSubmitted] = useState(false);
  const [acknowledgedBag, setAcknowledgedBag] = useState<string>();
  const [notice, setNotice] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const method = configuration.delivery.find(option => option.id === methodId);
  const requiresAddress = method?.kind !== 'pickup';
  const delivery = quoteDelivery(method, draft);
  const totals = orderTotals(items, { delivery: delivery.status === 'quoted' ? delivery.amount : undefined });
  const districts = useMemo(() => districtsFor(draft.region), [draft.region]);
  const wards = useMemo(() => wardsFor(draft.region, draft.district), [draft.region, draft.district]);
  const validation = validateDraft(draft, requiresAddress);
  const errors: DraftErrors = submitted ? validation : {};
  const bagChanged = unavailable > 0;
  const bagVersion = JSON.stringify([unavailable, ...items.map(item => [bagItemKey(item), item.quantity])]);
  const bagNeedsReview = bagChanged && acknowledgedBag !== bagVersion;
  const quantityIssue = items.some(item => item.quantity > variantCapacity(items, item, bagItemKey(item)));
  const selectedPayment = configuration.payments.find(option => option.kind === payment.kind);
  const deliveryError = configuration.delivery.length > 0 && !method ? 'Choose a delivery method.'
    : delivery.status === 'unsupported' ? 'Delivery is unavailable for this region. Change the address or delivery method.' : undefined;
  const paymentIssue = !configuration.payments.length ? undefined
    : !selectedPayment ? { field: 'method', message: 'Choose a payment method.' } as const
    : selectedPayment.kind === 'mobile-money' && (!payment.provider || !selectedPayment.providers.includes(payment.provider))
      ? { field: 'provider', message: 'Choose a mobile money provider.' } as const
    : selectedPayment.kind === 'mobile-money' && !normalizeMobileMoneyPhone(payment.reuseContact ? draft.phone : payment.phone)
      ? { field: 'phone', message: 'Enter a valid Tanzanian mobile money number.' } as const : undefined;

  function update(name: Exclude<keyof Draft, 'coordinates'>, value: string) {
    if (draft[name] === value) return;
    const next = { ...draft, [name]: value };
    if (name === 'region') { next.district = ''; next.ward = ''; }
    if (name === 'district') next.ward = '';
    change(next);
    setNotice('');
  }

  function field(name: Exclude<keyof Draft, 'coordinates'>) {
    return { name, value: draft[name], onChange: (value: string) => update(name, value), error: errors[name] };
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (bagNeedsReview || quantityIssue || notice || !items.length) return;
    setSubmitted(true);
    const phone = normalizeTanzaniaPhone(draft.phone);
    if (phone && phone !== draft.phone) change({ ...draft, phone });
    if (Object.keys(validation).length || deliveryError || paymentIssue) {
      requestAnimationFrame(() => {
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-checkout-error]')?.focus();
      });
      return;
    }

    // No checkout endpoint or authoritative quote exists. Never submit preview amounts.
    setNotice('Payment is unavailable in this preview. Your details and bag are still here.');
    requestAnimationFrame(() => feedback.current?.focus());
  }

  return <div className="shell checkout-shell checkout-page">
    <div className="checkout-title">
      <h1>Checkout</h1>
      {items.length > 0 && <p>Guest checkout <span aria-hidden="true">·</span> Tanzania</p>}
    </div>
    {!ready || !draftReady ? <p className="checkout-loading" role="status">Loading your checkout…</p>
      : !items.length ? <section className="checkout-empty">
        <ShoppingBag size={29} strokeWidth={1.5} aria-hidden="true" />
        <h2>{bagChanged ? 'Your jerseys are no longer available.' : 'Your bag is empty.'}</h2>
        <p>{bagChanged ? 'Browse the catalogue to find another jersey.' : 'Add a jersey to your bag to start checkout.'}</p>
        <Link className="shopping-primary" href="/shop">Explore Jerseys <ArrowRight size={16} aria-hidden="true" /></Link>
      </section> : <>
        {bagNeedsReview && <div className="checkout-alert">
          <p><strong>Your bag has changed.</strong> Unavailable configurations were excluded from checkout.</p>
          <div><Link className="checkout-link" href="/bag">Review Bag</Link>
            <button type="button" className="checkout-link" onClick={() => setAcknowledgedBag(bagVersion)}>Continue with available items</button></div>
        </div>}
        {quantityIssue && <p className="checkout-alert" role="alert">One or more quantities exceed the current limit. <Link className="checkout-link" href="/bag">Update Bag</Link></p>}
        <div className="checkout-layout">
          <OrderSummary items={items} totals={totals} delivery={delivery} />
          <form className="checkout-form" ref={form} noValidate onSubmit={review}>
            <section className="checkout-section" aria-labelledby="checkout-contact">
              <h2 id="checkout-contact">Contact information</h2>
              <div className="checkout-fields">
                <DraftField {...field('firstName')} label="First name" autoComplete="given-name" required />
                <DraftField {...field('lastName')} label="Last name" autoComplete="family-name" required />
                <DraftField {...field('phone')} label="Phone number" type="tel" autoComplete="tel" placeholder="0712 345 678" required />
                <DraftField {...field('email')} label="Email address" type="email" autoComplete="email" />
              </div>
            </section>
            <section className="checkout-section" aria-labelledby="checkout-delivery-method">
              <h2 id="checkout-delivery-method">Delivery method</h2>
              {configuration.delivery.length > 0
                ? <fieldset className="checkout-methods">
                  <legend className="shopping-sr-only">Choose a delivery method</legend>
                  {configuration.delivery.map((option, index) => <label className="checkout-option checkout-radio" key={option.id}>
                    <input name="delivery" type="radio" checked={methodId === option.id} data-checkout-error={submitted && deliveryError && !index ? '' : undefined}
                      aria-describedby={submitted && deliveryError ? 'checkout-delivery-error' : undefined}
                      onChange={() => { setMethodId(option.id); setNotice(''); }} />
                    <span><strong>{option.label}</strong>{option.kind === 'pickup' && <small>{option.address}</small>}</span>
                  </label>)}
                </fieldset>
                : <div className="checkout-option">
                  <Truck size={20} aria-hidden="true" />
                  <div><strong>Home delivery preview</strong><p>Delivery availability and pricing are pending.</p></div>
                </div>}
              {delivery.status === 'quoted' && <p className="checkout-help">{formatPrice(delivery.amount)}{delivery.estimate && ` · ${delivery.estimate}`}</p>}
              {method && delivery.status === 'pending' && <p className="checkout-help">The delivery charge is pending.</p>}
              {submitted && deliveryError && <p className="checkout-error" id="checkout-delivery-error">{deliveryError}</p>}
            </section>
            {requiresAddress && <section className="checkout-section" aria-labelledby="checkout-address">
              <h2 id="checkout-address">Delivery address</h2>
              <div className="checkout-fields">
                <LocationField id="checkout-region" label="Region" value={draft.region} options={regions} required
                  placeholder="Search regions" error={errors.region} onChange={value => update('region', value)} />
                <LocationField id="checkout-district" label="District" value={draft.district} options={districts} required
                  disabled={!draft.region} placeholder={draft.region ? 'Search districts' : 'Select a region first'}
                  error={errors.district} onChange={value => update('district', value)} />
                {wards.length > 0 && <LocationField id="checkout-ward" label="Ward / shehia" value={draft.ward} options={wards}
                  placeholder="Search wards" error={errors.ward} onChange={value => update('ward', value)} />}
                <DraftField {...field('street')} label="Street or area" autoComplete="address-line1" required />
                <DraftField {...field('building')} label="Building or house" autoComplete="address-line2" />
                <DraftField {...field('landmark')} label="Nearby landmark" />
                <div className="checkout-field-wide"><DraftField {...field('instructions')} label="Delivery instructions" multiline /></div>
              </div>
            </section>}
            <section className="checkout-section" aria-labelledby="checkout-payment">
              <h2 id="checkout-payment">Payment method</h2>
              <PaymentOptions methods={configuration.payments} value={payment} update={value => { setPayment(value); setNotice(''); }}
                contactPhone={draft.phone} error={submitted ? paymentIssue : undefined} />
            </section>
            <section className="checkout-section checkout-review" aria-labelledby="checkout-review">
              <h2 id="checkout-review">Order review</h2>
              <div className="checkout-action-total"><span>Estimated total</span><strong>{formatPrice(totals.total)}</strong></div>
              <button className="shopping-primary" type="submit" disabled={bagNeedsReview || quantityIssue || !!notice}>Continue to Payment <ArrowRight size={17} aria-hidden="true" /></button>
              {notice
                ? <p className="checkout-alert" ref={feedback} role="status" tabIndex={-1}>{notice}</p>
                : <p className="checkout-help">Checkout preview. Orders and payments are currently unavailable.</p>}
            </section>
          </form>
        </div>
      </>}
    <details className="checkout-privacy" id="checkout-privacy">
      <summary>Draft privacy</summary>
      <p>Your region, district and ward can be restored when you refresh this tab. Contact and street details stay in memory while you browse and clear on refresh. This preview sends no form details to JerseyTZ.</p>
    </details>
  </div>;
}
