'use client';

import { Banknote, CreditCard, Smartphone } from 'lucide-react';
import { formatPrice } from '../../lib/catalogue';
import { paymentLabels, type MobileMoneyProvider, type PaymentMethod } from '../../lib/checkout/model';

export type PaymentSelection = {
  kind: PaymentMethod['kind'] | '';
  provider: MobileMoneyProvider | '';
  phone: string;
  reuseContact: boolean;
};

export const emptyPayment: PaymentSelection = { kind: '', provider: '', phone: '', reuseContact: true };

export function PaymentOptions({ methods, value, update, contactPhone, error, amount }: {
  methods: readonly PaymentMethod[]; value: PaymentSelection; update: (value: PaymentSelection) => void;
  contactPhone: string; error?: { field: 'method' | 'provider' | 'phone'; message: string }; amount?: number;
}) {
  const selected = methods.find(method => method.kind === value.kind);

  if (!methods.length) return <div className="checkout-option checkout-payment-preview">
    <CreditCard size={20} aria-hidden="true" />
    <div><strong>Online payment unavailable</strong><p>Payment methods will appear here when checkout opens.</p></div>
  </div>;

  return <fieldset className="checkout-methods" aria-describedby={error ? 'checkout-payment-error' : undefined}>
    <legend className="shopping-sr-only">Select a payment method</legend>
    {methods.map((method, index) => {
      const Icon = method.kind === 'mobile-money' ? Smartphone : method.kind === 'card' ? CreditCard : Banknote;
      const title = method.kind === 'mobile-money' ? 'Mobile money' : method.kind === 'card' ? 'Card' : paymentLabels.cod;
      const labels = method.kind === 'mobile-money' ? method.providers.map(id => paymentLabels[id])
        : method.kind === 'card' ? method.networks.map(id => paymentLabels[id]) : [];
      return <label key={method.kind} className="checkout-option checkout-radio">
        <input type="radio" name="checkout-payment" data-checkout-error={error?.field === 'method' && index === 0 ? '' : undefined} checked={value.kind === method.kind}
          onChange={() => update({ ...emptyPayment, kind: method.kind })} />
        <Icon size={19} aria-hidden="true" />
        <span><strong>{title}</strong>{labels.length > 0 && <small>{labels.join(' · ')}</small>}</span>
      </label>;
    })}
    {selected?.kind === 'mobile-money' && <div className="checkout-wallet">
      <div className="checkout-field">
        <label htmlFor="checkout-wallet-provider">Mobile money provider</label>
        <select id="checkout-wallet-provider" aria-invalid={error?.field === 'provider'} value={value.provider}
          onChange={event => update({ ...value, provider: event.target.value as MobileMoneyProvider })}>
          <option value="">Select a provider</option>
          {selected.providers.map(id => <option value={id} key={id}>{paymentLabels[id]}</option>)}
        </select>
      </div>
      <label className="checkout-checkbox"><input type="checkbox" checked={value.reuseContact}
        onChange={event => update({ ...value, reuseContact: event.target.checked })} /> Use my contact number</label>
      <div className="checkout-field">
        <label htmlFor="checkout-wallet-phone">Payment phone number</label>
        <input id="checkout-wallet-phone" aria-invalid={error?.field === 'phone'} type="tel" inputMode="tel" autoComplete="off" maxLength={30}
          value={value.reuseContact ? contactPhone : value.phone} readOnly={value.reuseContact}
          onChange={event => update({ ...value, phone: event.target.value })} />
      </div>
      <p className="checkout-help">{amount === undefined ? 'The payment amount is pending a confirmed total.' : `Payment amount ${formatPrice(amount)}`}</p>
      <p className="checkout-help">When payment is available, approve it in your mobile money provider’s prompt.</p>
    </div>}
    {error && <p className="checkout-error" id="checkout-payment-error">{error.message}</p>}
  </fieldset>;
}
