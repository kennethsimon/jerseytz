'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { commerceApi, type CommerceOrder } from '../../lib/commerce-api';
import { formatPrice } from '../../lib/catalogue';
import { orderTotals } from '../../lib/bag';
import { normalizeTanzaniaPhone } from '../../lib/checkout/model';
import { districtsFor, regions, wardsFor } from '../../lib/checkout/tanzania';
import { useBag } from '../bag/BagProvider';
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

export function LiveCheckout() {
  const { items, ready, commerceError, syncCommerce } = useBag();
  const { draft, change, draftReady } = useCheckoutDraft();
  const [options, setOptions] = useState<Options>({ rates: [], pickup: [] });
  const [method, setMethod] = useState('');
  const [quote, setQuote] = useState<Quote>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [addressId, setAddressId] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const idempotency = useRef('');
  const router = useRouter();
  const pickup = options.pickup.find(option => option.id === method);
  const districts = districtsFor(draft.region);
  const wards = wardsFor(draft.region, draft.district);

  useEffect(() => {
    let active = true;
    void commerceApi<CustomerAddress[]>('account/addresses')
      .then(rows => {
        if (active) setAddresses(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function applyAddress(id: string) {
    setAddressId(id);
    const address = addresses.find(row => row.id === id);
    if (!address) return;
    setMethod('');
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
    const query = new URLSearchParams({ region: draft.region, district: draft.district });
    setOptionsError('');
    void commerceApi<Options>('delivery/options?' + query)
      .then(result => {
        if (current) setOptions(result);
      })
      .catch(() => {
        if (current) {
          setOptions({ rates: [], pickup: [] });
          setOptionsError('Delivery options could not be loaded.');
        }
      });
    return () => {
      current = false;
    };
  }, [draft.region, draft.district]);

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
      | 'instructions',
    value: string,
  ) {
    setQuote(undefined);
    if (['region', 'district', 'ward', 'street', 'instructions'].includes(name)) setAddressId('');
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
    if (busy) return;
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
      idempotency.current = crypto.randomUUID();
      setQuote(quoted);
    } catch (failure) {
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
  return (
    <div className="shell checkout-shell checkout-page">
      <div className="checkout-title">
        <h1>Checkout</h1>
      </div>
      {commerceError && (
        <p className="checkout-alert" role="alert">
          {commerceError}
        </p>
      )}
      {!ready || !draftReady ? (
        <p role="status">Loading checkout…</p>
      ) : !items.length ? (
        <section className="checkout-empty">
          <h2>Your bag is empty</h2>
          <Link className="shopping-primary" href="/shop">
            Explore Jerseys
          </Link>
        </section>
      ) : (
        <div className="checkout-layout">
          <OrderSummary items={items} totals={totals} delivery={delivery} quoted={!!quote} />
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
                    name="instructions"
                    label="Delivery instructions"
                    value={draft.instructions}
                    onChange={value => update('instructions', value)}
                    multiline
                  />
                </div>
              </section>
            )}
            <section className="checkout-section">
              <h2>Delivery method</h2>
              <fieldset className="checkout-methods">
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
              {!options.rates.length && !options.pickup.length && (
                <p>{optionsError || 'Select your delivery district to see available options.'}</p>
              )}
            </section>
            <section className="checkout-section checkout-review">
              <h2>Order review</h2>
              {quote && (
                <div className="checkout-action-total">
                  <span>Quoted total</span>
                  <strong>{formatPrice(quote.totalTzs)}</strong>
                </div>
              )}
              {error && (
                <p className="checkout-error" role="alert">
                  {error}
                </p>
              )}
              <button className="shopping-primary" type="submit" disabled={busy}>
                {busy ? 'Please wait…' : quote ? 'Place order' : 'Review quote'}{' '}
                <ArrowRight size={17} aria-hidden="true" />
              </button>
              {quote && (
                <button
                  className="checkout-link"
                  type="button"
                  onClick={() => setQuote(undefined)}
                  disabled={busy}
                >
                  Refresh quote
                </button>
              )}
              <p className="checkout-help">Orders are placed with payment pending.</p>
            </section>
          </form>
        </div>
      )}
    </div>
  );
}
