'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, PackageSearch } from 'lucide-react';
import { commerceApi, type CommerceOrder } from '../../lib/commerce-api';
import { useStorefront } from '../layout/StorefrontContext';
import { authHref } from '../../lib/auth/routes';
import { validTrackingContact } from '../../lib/orders/tracking';

export function TrackingForm({ exampleHref }: { exampleHref?: string }) {
  const { liveCatalogue } = useStorefront();
  const [reference, setReference] = useState('');
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  const [contact, setContact] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const validReference = /^[a-z0-9][a-z0-9-]{4,39}$/i.test(reference.trim());
  const validContact = validTrackingContact(method, contact);
  const referenceError = submitted && !validReference;
  const contactError = submitted && !validContact;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setLookupError(null);
    if (!validReference || (!liveCatalogue && !validContact)) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setLoading(true);
    try {
      if (liveCatalogue) {
        const order = await commerceApi<CommerceOrder>(
          'orders/tracking?' + new URLSearchParams({ reference: reference.trim() }),
        );
        router.push('/track-order/' + encodeURIComponent(order.reference));
        return;
      }
      const res = await fetch('/api/checkout/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: reference.trim(), method, contact: contact.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reference?: string;
        trackingToken?: string;
        error?: string;
      };
      if (res.ok && data.ok && data.reference && data.trackingToken) {
        router.push(
          `/track-order/${encodeURIComponent(data.reference)}?token=${encodeURIComponent(data.trackingToken)}`,
        );
        return;
      }
      setLookupError(data.error ?? 'Order lookup is unavailable or no matching order was found.');
    } catch {
      setLookupError('Unable to check order status right now.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="post-tracking">
      <div className="post-heading">
        <div className="post-state-icon">
          <PackageSearch size={25} strokeWidth={1.6} aria-hidden="true" />
        </div>
        <h1>Track your order</h1>
        <p>Follow your jersey from our store to your doorstep.</p>
      </div>
      <form ref={form} onSubmit={submit} noValidate className="post-track-form">
        <div className="checkout-field">
          <label htmlFor="tracking-reference">Order reference</label>
          <input
            id="tracking-reference"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={reference}
            maxLength={40}
            required
            aria-invalid={referenceError}
            aria-describedby={
              referenceError ? 'tracking-reference-error' : 'tracking-reference-help'
            }
            onChange={event => {
              setReference(event.target.value);
              setLookupError(null);
            }}
          />
          {referenceError ? (
            <p className="checkout-error" id="tracking-reference-error">
              Enter a valid order reference.
            </p>
          ) : (
            <p id="tracking-reference-help" className="checkout-help">
              Use the reference on your order confirmation (e.g. JTZ-1001).
            </p>
          )}
        </div>
        {!liveCatalogue && (
          <>
            <fieldset className="post-track-method">
              <legend>Verification method</legend>
              {(['phone', 'email'] as const).map(option => (
                <label className="checkout-checkbox" key={option}>
                  <input
                    type="radio"
                    name="tracking-method"
                    checked={option === method}
                    onChange={() => {
                      setMethod(option);
                      setContact('');
                      setSubmitted(false);
                      setLookupError(null);
                    }}
                  />{' '}
                  {option === 'phone' ? 'Phone number' : 'Email address'}
                </label>
              ))}
            </fieldset>
            <div className="checkout-field">
              <label htmlFor="tracking-contact">
                {method === 'phone' ? 'Order phone number' : 'Order email address'}
              </label>
              <input
                id="tracking-contact"
                type={method === 'phone' ? 'tel' : 'email'}
                required
                autoComplete={method === 'phone' ? 'tel' : 'email'}
                maxLength={150}
                value={contact}
                aria-invalid={contactError}
                aria-describedby={contactError ? 'tracking-contact-error' : undefined}
                onChange={event => {
                  setContact(event.target.value);
                  setLookupError(null);
                }}
              />
              {contactError && (
                <p id="tracking-contact-error" className="checkout-error">
                  {method === 'phone'
                    ? 'Enter a valid Tanzanian phone number.'
                    : 'Enter a valid email address.'}
                </p>
              )}
            </div>
          </>
        )}
        {lookupError && (
          <p className="checkout-error" role="alert">
            {lookupError}
          </p>
        )}
        <button className="shopping-primary" type="submit" disabled={loading}>
          {loading ? 'Checking Order…' : 'Track Order'} <ArrowRight size={17} aria-hidden="true" />
        </button>
        <p className="post-muted" role="status">
          {liveCatalogue
            ? 'Use the browser you checked out with, or sign in to view orders placed from your account.'
            : 'Enter the reference and phone/email used during checkout.'}
        </p>
        <Link className="checkout-link" href={authHref('login', '/track-order')}>
          Sign in to your account
        </Link>
        {lookupError && exampleHref && (
          <Link className="checkout-link" href={exampleHref}>
            View a sample tracking timeline
          </Link>
        )}
      </form>
    </div>
  );
}
