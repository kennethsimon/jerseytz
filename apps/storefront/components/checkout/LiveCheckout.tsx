'use client';

import { CheckoutLoading } from './CheckoutLoading';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { commerceApi, type CommerceOrder } from '../../lib/commerce-api';
import { formatPrice } from '../../lib/catalogue';
import { authHref } from '../../lib/auth/routes';
import { orderTotals } from '../../lib/bag';
import { normalizeTanzaniaPhone } from '../../lib/checkout/model';
import { districtsFor, regions, wardsFor } from '../../lib/checkout/tanzania';
import { useBag } from '../bag/BagProvider';
import { Skeleton } from '../shared/Loading';
import { useDelayedPending } from '../shared/useDelayedPending';
import { DraftField } from './DraftField';
import { LocationField } from './LocationField';
import { OrderSummary } from './OrderSummary';
import type { CustomerAddress } from '../../lib/account/model';
import { useCheckoutDraft } from './useCheckoutDraft';

type Session = { id: string; version: number };
type Quote = Session & {
  totalTzs: number;
  deliveryTzs: number;
  subtotalTzs: number;
  printingTzs: number;
};
type Options = {
  rates: { id: string; name: string; amountTzs: number }[];
  pickup: { id: string; name: string; street: string }[];
};

const emptyOptions: Options = { rates: [], pickup: [] };

export function LiveCheckout() {
  const { items, ready, commerceError, syncCommerce } = useBag();
  const { draft, change, draftReady } = useCheckoutDraft();
  const [deliveryOptions, setDeliveryOptions] = useState<{ requestKey: string; options?: Options }>();
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [method, setMethod] = useState('');
  const [quote, setQuote] = useState<Quote>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [accountAddresses, setAccountAddresses] = useState<CustomerAddress[]>();
  const addresses = accountAddresses ?? [];
  const [addressId, setAddressId] = useState('');
  const locationQuery = new URLSearchParams({ region: draft.region, district: draft.district }).toString();
  const optionsRequestKey = `${optionsAttempt}:${locationQuery}`;
  const optionsPending = deliveryOptions?.requestKey !== optionsRequestKey;
  const options = optionsPending ? emptyOptions : deliveryOptions?.options ?? emptyOptions;
  const optionsError = !optionsPending && !deliveryOptions?.options;
  const showDeliverySkeleton = useDelayedPending(optionsPending);
  const quoteRevision = useRef(0);
  const idempotency = useRef('');
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  const pickup = options.pickup.find(option => option.id === method);
  const districts = districtsFor(draft.region);
  const wards = wardsFor(draft.region, draft.district);

  useEffect(() => {
    let active = true;
    void commerceApi<CustomerAddress[]>('account/addresses')
      .then(rows => {
        if (active) setAccountAddresses(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (quote) reviewHeading.current?.focus();
  }, [quote]);

  function applyAddress(id: string) {
    setAddressId(id);
    const address = addresses.find(row => row.id === id);
    if (!address) return;
    setMethod('');
    quoteRevision.current++;
    setQuote(undefined);
    const { region, district, ward, street, building, landmark, instructions } = address;
    change({
      ...draft,
      region,
      district,
      ward: ward ?? '',
      street,
      building: building ?? '',
      landmark: landmark ?? '',
      instructions: instructions ?? '',
      phone: draft.phone || address.phone,
    });
  }

  useEffect(() => {
    let current = true;
    void commerceApi<Options>('delivery/options?' + locationQuery)
      .then(result => {
        if (current) setDeliveryOptions({ requestKey: optionsRequestKey, options: result });
      })
      .catch(() => {
        if (current) setDeliveryOptions({ requestKey: optionsRequestKey });
      });
    return () => {
      current = false;
    };
  }, [locationQuery, optionsRequestKey]);

  function update(
    name:
      | 'firstName'
      | 'lastName'
      | 'email'
      | 'phone'
      | 'region'
      | 'district'
      | 'ward'
      | 'street'
      | 'building'
      | 'landmark'
      | 'instructions',
    value: string,
  ) {
    quoteRevision.current++;
    setQuote(undefined);
    if (
      ['region', 'district', 'ward', 'street', 'building', 'landmark', 'instructions'].includes(
        name,
      )
    )
      setAddressId('');
    if (name === 'region' || name === 'district') setMethod('');
    change({
      ...draft,
      [name]: value,
      ...(name === 'region' && { district: '', ward: '' }),
      ...(name === 'district' && { ward: '' }),
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || optionsPending) return;
    setError('');
    const phone = normalizeTanzaniaPhone(draft.phone);
    if (!phone || !draft.email.trim() || !draft.firstName.trim() || !draft.lastName.trim()) {
      setError('Enter your name, email and Tanzanian mobile number.');
      return;
    }
    if (!method) {
      setError('Choose an available delivery or pickup option.');
      return;
    }
    const revision = quoteRevision.current;
    setBusy(true);
    try {
      if (quote) {
        const placed = await commerceApi<CommerceOrder>(
          'checkout/sessions/' + quote.id + '/confirm',
          'POST',
          {
            version: quote.version,
            contact: {
              name: draft.firstName.trim() + ' ' + draft.lastName.trim(),
              email: draft.email.trim(),
              phone,
            },
          },
          idempotency.current,
        );
        await syncCommerce().catch(() => undefined);
        router.push('/checkout/placed/' + placed.id);
        return;
      }
      if (
        !pickup &&
        (!draft.district || (wards.length > 0 && !draft.ward) || !draft.street.trim())
      ) {
        setError('Complete the delivery address.');
        return;
      }
      const session = await commerceApi<Session>('checkout/sessions', 'POST');
      const quoted = await commerceApi<Quote>(
        'checkout/sessions/' + session.id + '/quote',
        'POST',
        {
          version: session.version,
          ...(pickup
            ? { pickupId: pickup.id }
            : {
                rateId: method,
                destination: {
                  region: draft.region,
                  district: draft.district,
                  ward: draft.ward,
                  street: draft.street,
                  instructions: [draft.building, draft.landmark, draft.instructions]
                    .filter(Boolean)
                    .join(' · ')
                    .slice(0, 500),
                },
              }),
        },
      );
      if (revision === quoteRevision.current) {
        idempotency.current = crypto.randomUUID();
        setQuote(quoted);
      }
    } catch (failure) {
      if (revision === quoteRevision.current)
        setError(failure instanceof Error ? failure.message : 'Checkout is temporarily unavailable.');
    } finally {
      setBusy(false);
    }
  }

  const estimates = orderTotals(items);
  const totals = quote
    ? {
        ...estimates,
        merchandise: quote.subtotalTzs,
        personalization: quote.printingTzs,
        subtotal: quote.subtotalTzs + quote.printingTzs,
        delivery: quote.deliveryTzs,
        total: quote.totalTzs,
      }
    : estimates;
  const delivery = quote
    ? { status: 'quoted' as const, amount: quote.deliveryTzs }
    : { status: 'pending' as const };
  const draftPrivacy = (
    <details className="checkout-privacy" id="checkout-privacy">
      <summary>Draft privacy</summary>
      <p>
        This tab remembers your region, district and ward on refresh. JerseyTZ uses your delivery
        address to quote delivery and saves your contact details when you place the order.
      </p>
    </details>
  );

  if (quote && items.length) {
    const deliveryName = pickup?.name ?? options.rates.find(rate => rate.id === method)?.name;
    const address =
      pickup?.street ??
      [
        draft.street,
        draft.building,
        wards.find(place => place.id === draft.ward)?.label,
        districts.find(place => place.id === draft.district)?.label,
        regions.find(place => place.id === draft.region)?.label,
      ]
        .filter(Boolean)
        .join(', ');

    return (
      <div className="shell checkout-shell post-page">
        <div className="post-heading">
          <h1 ref={reviewHeading} tabIndex={-1}>
            Review &amp; payment
          </h1>
          <p>Review your delivery quote and order total.</p>
        </div>
        <div className="post-split post-live-payment">
          <OrderSummary items={items} totals={totals} delivery={delivery} quoted />
          <form className="post-stack" onSubmit={event => void submit(event)}>
            <section className="post-section">
              <h2>Contact and delivery</h2>
              <div className="post-meta">
                <div>
                  <span>Contact</span>
                  <strong>
                    {draft.firstName} {draft.lastName}
                  </strong>
                  <p>
                    {draft.phone} · {draft.email}
                  </p>
                </div>
                <div>
                  <span>{deliveryName ?? 'Delivery'}</span>
                  <strong>{address}</strong>
                  <p>{formatPrice(quote.deliveryTzs)}</p>
                </div>
              </div>
              <button
                type="button"
                className="checkout-link"
                disabled={busy}
                onClick={() => {
                  setError('');
                  setQuote(undefined);
                }}
              >
                Edit details or refresh quote
              </button>
            </section>
            <section className="post-section">
              <h2>Payment method</h2>
              <p>
                Online payment is currently unavailable. You can place your order with payment
                pending.
              </p>
            </section>
            {error && (
              <p className="checkout-alert" role="alert">
                {error}
              </p>
            )}
            <div className="post-actions">
              <div className="checkout-action-total">
                <span>Quoted total</span>
                <strong>{formatPrice(quote.totalTzs)}</strong>
              </div>
              <button className="shopping-primary" type="submit" disabled={busy}>
                {busy ? 'Placing order…' : 'Place order'}{' '}
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
        {draftPrivacy}
      </div>
    );
  }

  return (
    <div className="shell checkout-shell checkout-page">
      <div className="checkout-title">
        <h1>Checkout</h1>
        {items.length > 0 && (
          <p>
            {accountAddresses ? 'Account checkout' : 'Guest checkout'}{' '}
            <span aria-hidden="true">·</span> Tanzania
            {!accountAddresses && (
              <>
                {' '}
                <Link
                  className="checkout-link checkout-account-link"
                  href={authHref('login', '/checkout')}
                >
                  Sign in
                </Link>
              </>
            )}
          </p>
        )}
      </div>
      {commerceError && (
        <p className="checkout-alert" role="alert">
          {commerceError}
        </p>
      )}
      {!ready || !draftReady ? (
        <CheckoutLoading />
      ) : !items.length ? (
        <section className="checkout-empty">
          <ShoppingBag size={29} strokeWidth={1.5} aria-hidden="true" />
          <h2>Your bag is empty.</h2>
          <p>Add a jersey to your bag to start checkout.</p>
          <Link className="shopping-primary" href="/shop">
            Explore Jerseys <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <div className="checkout-layout">
          <OrderSummary items={items} totals={totals} delivery={delivery} updating={busy ? 'Calculating your delivery quote…' : undefined} />
          <form className="checkout-form" onSubmit={event => void submit(event)}>
            <section className="checkout-section">
              <h2>Contact information</h2>
              <div className="checkout-fields">
                <DraftField
                  name="firstName"
                  label="First name"
                  value={draft.firstName}
                  onChange={value => update('firstName', value)}
                  required
                  autoComplete="given-name"
                />
                <DraftField
                  name="lastName"
                  label="Last name"
                  value={draft.lastName}
                  onChange={value => update('lastName', value)}
                  required
                  autoComplete="family-name"
                />
                <DraftField
                  name="phone"
                  label="Phone number"
                  value={draft.phone}
                  onChange={value => update('phone', value)}
                  type="tel"
                  required
                  autoComplete="tel"
                />
                <DraftField
                  name="email"
                  label="Email address"
                  value={draft.email}
                  onChange={value => update('email', value)}
                  type="email"
                  required
                  autoComplete="email"
                />
              </div>
            </section>
            {!pickup && (
              <section className="checkout-section">
                <h2>Delivery address</h2>
                {addresses.length > 0 && (
                  <label className="checkout-field">
                    <span>Saved address</span>
                    <select value={addressId} onChange={event => applyAddress(event.target.value)}>
                      <option value="">Enter a delivery address</option>
                      {addresses.map(address => (
                        <option key={address.id} value={address.id}>
                          {address.label} · {address.street}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="checkout-fields">
                  <LocationField
                    id="checkout-region"
                    label="Region"
                    required
                    value={draft.region}
                    options={regions}
                    onChange={value => update('region', value)}
                    placeholder="Search regions"
                  />
                  <LocationField
                    id="checkout-district"
                    label="District"
                    required
                    value={draft.district}
                    options={districts}
                    onChange={value => update('district', value)}
                    disabled={!draft.region}
                    placeholder="Search districts"
                  />
                  {wards.length > 0 && (
                    <LocationField
                      id="checkout-ward"
                      label="Ward / shehia"
                      required
                      value={draft.ward}
                      options={wards}
                      onChange={value => update('ward', value)}
                      placeholder="Search wards"
                    />
                  )}
                  <DraftField
                    name="street"
                    label="Street or area"
                    required
                    value={draft.street}
                    onChange={value => update('street', value)}
                    autoComplete="address-line1"
                  />
                  <DraftField
                    name="building"
                    label="Building or house"
                    value={draft.building}
                    onChange={value => update('building', value)}
                    autoComplete="address-line2"
                  />
                  <DraftField
                    name="landmark"
                    label="Nearby landmark"
                    value={draft.landmark}
                    onChange={value => update('landmark', value)}
                  />
                  <div className="checkout-field-wide">
                    <DraftField
                      name="instructions"
                      label="Delivery instructions"
                      value={draft.instructions}
                      onChange={value => update('instructions', value)}
                      multiline
                    />
                  </div>
                </div>
              </section>
            )}
            <section className="checkout-section">
              <h2>Delivery method</h2>
              {optionsPending && <p className="shopping-sr-only" role="status">Loading delivery options…</p>}
              <fieldset className="checkout-methods" aria-busy={optionsPending}>
                <legend className="shopping-sr-only">Choose a delivery method</legend>
                {[
                  ...options.rates.map(rate => ({ ...rate, text: formatPrice(rate.amountTzs) })),
                  ...options.pickup.map(location => ({ ...location, text: location.street })),
                ].map(option => (
                  <label className="checkout-option checkout-radio" key={option.id}>
                    <input
                      type="radio"
                      name="delivery"
                      checked={method === option.id}
                      onChange={() => {
                        quoteRevision.current++;
                        setMethod(option.id);
                        setQuote(undefined);
                      }}
                    />
                    <span>
                      <strong>{option.name}</strong>
                      <small>{option.text}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              {showDeliverySkeleton && <div className="store-skeleton-rows" aria-hidden="true">
                <Skeleton className="store-skeleton-field" />
                <Skeleton className="store-skeleton-field" />
              </div>}
              {optionsError ? <div role="alert">
                <p>Delivery options could not be loaded.</p>
                <button type="button" className="checkout-link" onClick={() => setOptionsAttempt(attempt => attempt + 1)}>
                  Try again
                </button>
              </div> : !optionsPending && !options.rates.length && !options.pickup.length && (
                <p>Select your delivery district to see available options.</p>
              )}
            </section>
            <section className="checkout-section checkout-review">
              <h2>Order review</h2>
              <div className="checkout-action-total">
                <span>Estimated total</span>
                <strong>{formatPrice(totals.total)}</strong>
              </div>
              {error && (
                <p className="checkout-error" role="alert">
                  {error}
                </p>
              )}
              <button className="shopping-primary" type="submit" disabled={busy || optionsPending || optionsError}>
                {busy ? 'Getting quote…' : 'Review quote'}{' '}
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </section>
          </form>
        </div>
      )}
      {draftPrivacy}
    </div>
  );
}
