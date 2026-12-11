'use client';

import { CheckoutLoading } from './CheckoutLoading';
import { useMemo, useRef, useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ShoppingBag, Truck } from 'lucide-react';
import { bagItemKey, orderTotals, variantCapacity } from '../../lib/bag';
import { formatPrice } from '../../lib/catalogue';
import { authHref } from '../../lib/auth/routes';
import {
  checkoutConfiguration, normalizeMobileMoneyPhone, normalizeTanzaniaPhone, quoteDelivery, validateDraft,
  type CheckoutConfiguration, type Draft, type DraftErrors,
} from '../../lib/checkout/model';
import { districtsFor, regions, wardsFor } from '../../lib/checkout/tanzania';
import { useBag } from '../bag/BagProvider';
import { DraftField } from './DraftField';
import { LocationField } from './LocationField';
import { OrderSummary } from './OrderSummary';
import { PaymentOptions } from './PaymentOptions';
import { useCheckoutDraft } from './useCheckoutDraft';

export function Checkout({ configuration = checkoutConfiguration }: { configuration?: CheckoutConfiguration }) {
  const { items, ready, unavailable, discountCode, discountEval, discountPending, applyDiscountCode, removeDiscountCode } = useBag();
  const { draft, change, methodId: savedMethodId, setMethodId, payment, setPayment, draftReady } = useCheckoutDraft();
  const [submitted, setSubmitted] = useState(false);
  const [acknowledgedBag, setAcknowledgedBag] = useState<string>();
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [continuing, startContinuing] = useTransition();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const methodId = savedMethodId || (configuration.delivery[0]?.id ?? '');
  const method = configuration.delivery.find(option => option.id === methodId);
  const requiresAddress = method?.kind !== 'pickup';
  const baseSubtotal = orderTotals(items).subtotal;
  const rawDelivery = quoteDelivery(method, draft, baseSubtotal);
  const hasFreeDeliveryPromo = !!discountEval?.applied.some(a => a.type === 'free-delivery');
  const delivery = rawDelivery.status === 'quoted' && hasFreeDeliveryPromo
    ? { ...rawDelivery, amount: 0 }
    : rawDelivery;
  const totals = orderTotals(items, {
    discount: discountEval?.merchandiseDiscount ?? 0,
    delivery: delivery.status === 'quoted' ? delivery.amount : undefined,
  });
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
  }

  function field(name: Exclude<keyof Draft, 'coordinates'>) {
    return { name, value: draft[name], onChange: (value: string) => update(name, value), error: errors[name] };
  }

  const policy = configuration.policy;
  const checkoutPaused = policy && policy.availabilityMode !== 'open';
  const promoEnabled = policy ? policy.discountCodesEnabled : true;
  const [termsAccepted, setTermsAccepted] = useState(false);

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutPaused || bagNeedsReview || quantityIssue || continuing || !items.length) return;
    if (policy?.requireTermsAcceptance && !termsAccepted) {
      setSubmitted(true);
      return;
    }
    setSubmitted(true);
    const phone = normalizeTanzaniaPhone(draft.phone);
    if (phone && phone !== draft.phone) change({ ...draft, phone });
    if (Object.keys(validation).length || deliveryError || paymentIssue) {
      requestAnimationFrame(() => {
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-checkout-error]')?.focus();
      });
      return;
    }

    setMethodId(methodId);
    startContinuing(() => router.push('/checkout/payment'));
  }

  return <div className="shell checkout-shell checkout-page">
    <div className="checkout-title">
      <h1>Checkout</h1>
      {items.length > 0 && <p>Guest checkout <span aria-hidden="true">·</span> Tanzania <Link className="checkout-link checkout-account-link" href={authHref('login', '/checkout')}>Sign in</Link></p>}
    </div>
    {!ready || !draftReady ? <CheckoutLoading />
      : !items.length ? <section className="checkout-empty">
        <ShoppingBag size={29} strokeWidth={1.5} aria-hidden="true" />
        <h2>{bagChanged ? 'Your jerseys are no longer available.' : 'Your bag is empty.'}</h2>
        <p>{bagChanged ? 'Browse the catalogue to find another jersey.' : 'Add a jersey to your bag to start checkout.'}</p>
        <Link className="shopping-primary" href="/shop">Explore Jerseys <ArrowRight size={16} aria-hidden="true" /></Link>
      </section> : <>
        {checkoutPaused && (
          <div className="checkout-alert" role="alert">
            <p>
              <strong>Checkout is temporarily paused.</strong>{' '}
              {policy?.availabilityMessage || 'You can continue browsing jerseys and tracking existing orders while we complete store updates.'}
            </p>
            <div><Link className="checkout-link" href="/track-order">Track an existing order</Link></div>
          </div>
        )}
        {bagNeedsReview && <div className="checkout-alert">
          <p><strong>Your bag has changed.</strong> Unavailable configurations were excluded from checkout.</p>
          <div><Link className="checkout-link" href="/bag">Review Bag</Link>
            <button type="button" className="checkout-link" onClick={() => setAcknowledgedBag(bagVersion)}>Continue with available items</button></div>
        </div>}
        {quantityIssue && <p className="checkout-alert" role="alert">One or more quantities exceed the current limit. <Link className="checkout-link" href="/bag">Update Bag</Link></p>}
        <div className="checkout-layout">
          <OrderSummary items={items} totals={totals} delivery={delivery} updating={discountPending ? 'Updating the discount and total…' : undefined} />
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
                      onChange={() => setMethodId(option.id)} />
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
            {promoEnabled && <section className="checkout-section" aria-labelledby="checkout-promo">
              <h2 id="checkout-promo">Promotions &amp; discount code</h2>
              {discountEval?.applied.map(ap => (
                <div key={ap.discountId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'var(--surface, #f6f6f6)', marginBottom: 8, fontSize: 13 }}>
                  <span><strong>{ap.code || ap.title}</strong> · {ap.summary}</span>
                  {ap.method === 'code' && <button type="button" className="checkout-link" onClick={() => { removeDiscountCode(); setPromoMsg(null); }}>Remove</button>}
                </div>
              ))}
              {discountCode && discountEval?.rejected.map((rej, i) => (
                <p key={i} className="checkout-error">{rej.message}</p>
              ))}
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={promoInput}
                  onChange={e => setPromoInput(e.target.value.toUpperCase())}
                  placeholder="Enter code (e.g. MATCHDAY10)"
                  aria-label="Discount code"
                  style={{ flex: 1, minHeight: 42, padding: '0 12px', border: '1px solid #d4d4d8' }}
                />
                <button
                  type="button"
                  className="shopping-primary"
                  disabled={discountPending || !promoInput.trim()}
                  onClick={async () => {
                    const res = await applyDiscountCode(promoInput);
                    if (res.applied) { setPromoInput(''); setPromoMsg({ text: res.message }); }
                    else setPromoMsg({ text: res.message, error: true });
                  }}
                >{discountPending ? 'Checking…' : 'Apply'}</button>
              </div>
              {promoMsg && <p className={promoMsg.error ? 'checkout-error' : 'checkout-help'}>{promoMsg.text}</p>}
            </section>}
            <section className="checkout-section" aria-labelledby="checkout-payment">
              <h2 id="checkout-payment">Payment method</h2>
              <PaymentOptions methods={configuration.payments} value={payment} update={setPayment}
                contactPhone={draft.phone} amount={delivery.status === 'quoted' ? totals.total : undefined}
                error={submitted ? paymentIssue : undefined} />
            </section>
            <section className="checkout-section checkout-review" aria-labelledby="checkout-review">
              <h2 id="checkout-review">Order review</h2>
              {policy?.requireTermsAcceptance && (
                <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, marginBottom: 10 }}>
                  <input type="checkbox" checked={termsAccepted} onChange={e => setTermsAccepted(e.target.checked)} />
                  <span>I agree to the JerseyTZ Terms &amp; Conditions and Return Policy.</span>
                </label>
              )}
              {submitted && policy?.requireTermsAcceptance && !termsAccepted && (
                <p className="checkout-error">Please accept the Terms &amp; Conditions to continue.</p>
              )}
              <div className="checkout-action-total"><span>{delivery.status === 'quoted' ? 'Total' : 'Estimated total'}</span><strong>{formatPrice(totals.total)}</strong></div>
              <button className="shopping-primary" type="submit" disabled={!!checkoutPaused || bagNeedsReview || quantityIssue || continuing}>Continue to Payment <ArrowRight size={17} aria-hidden="true" /></button>
              <p className="checkout-help">Simulated payment mode — review and complete test payment on the next step.</p>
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
