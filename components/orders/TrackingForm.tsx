'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, PackageSearch } from 'lucide-react';
import { authHref } from '../../lib/auth/routes';
import { validTrackingContact } from '../../lib/orders/tracking';

export function TrackingForm({ exampleHref }: { exampleHref?: string }) {
  const [reference, setReference] = useState('');
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  const [contact, setContact] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const validReference = /^[a-z0-9][a-z0-9-]{4,39}$/i.test(reference.trim());
  const validContact = validTrackingContact(method, contact);
  const referenceError = submitted && !validReference;
  const contactError = submitted && !validContact;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (!validReference || !validContact) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setMessage(true);
  }

  return <div className="post-tracking">
    <div className="post-heading">
      <div className="post-state-icon"><PackageSearch size={25} strokeWidth={1.6} aria-hidden="true" /></div>
      <h1>Track your order</h1>
      <p>Follow your jersey from our store to your doorstep.</p>
    </div>
    <form ref={form} onSubmit={submit} noValidate className="post-track-form">
      <div className="checkout-field">
        <label htmlFor="tracking-reference">Order reference</label>
        <input id="tracking-reference" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          value={reference} maxLength={40} required aria-invalid={referenceError}
          aria-describedby={referenceError ? 'tracking-reference-error' : 'tracking-reference-help'}
          onChange={event => { setReference(event.target.value); setMessage(false); }} />
        {referenceError ? <p className="checkout-error" id="tracking-reference-error">Enter a valid order reference.</p>
          : <p id="tracking-reference-help" className="checkout-help">Use the reference on your order confirmation.</p>}
      </div>
      <fieldset className="post-track-method">
        <legend>Verification method</legend>
        {(['phone', 'email'] as const).map(option => <label className="checkout-checkbox" key={option}>
          <input type="radio" name="tracking-method" checked={option === method} onChange={() => {
            setMethod(option); setContact(''); setSubmitted(false); setMessage(false);
          }} /> {option === 'phone' ? 'Phone number' : 'Email address'}
        </label>)}
      </fieldset>
      <div className="checkout-field">
        <label htmlFor="tracking-contact">{method === 'phone' ? 'Order phone number' : 'Order email address'}</label>
        <input id="tracking-contact" type={method === 'phone' ? 'tel' : 'email'} required
          autoComplete={method === 'phone' ? 'tel' : 'email'} maxLength={150}
          value={contact} aria-invalid={contactError} aria-describedby={contactError ? 'tracking-contact-error' : undefined}
          onChange={event => { setContact(event.target.value); setMessage(false); }} />
        {contactError && <p id="tracking-contact-error" className="checkout-error">
          {method === 'phone' ? 'Enter a valid Tanzanian phone number.' : 'Enter a valid email address.'}
        </p>}
      </div>
      <button className="shopping-primary" type="submit" disabled={message}>Continue to Verification <ArrowRight size={17} aria-hidden="true" /></button>
      <p className="post-muted" role="status">{message
        ? 'Verification is unavailable. Your details stayed on this page.'
        : 'Tracking preview. Live order verification is unavailable.'}</p>
      <Link className="checkout-link" href={authHref('login', '/track-order')}>Sign in to your account</Link>
      {message && exampleHref && <Link className="checkout-link" href={exampleHref}>View a sample tracking timeline</Link>}
    </form>
  </div>;
}
