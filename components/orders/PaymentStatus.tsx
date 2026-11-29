import Link from 'next/link';
import { ArrowRight, Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { formatPrice } from '../../lib/catalogue';
import { mayStartPayment, type FailureReason, type PaymentAttempt, type PaymentState } from '../../lib/checkout/payment-provider';
import { formatOrderDate } from '../../lib/orders/tracking';

const messages: Record<PaymentState['state'], [string, string, string]> = {
  initiating: ['Starting payment', 'Initializing', 'Stay on this page while we wait for the provider to respond.'],
  'awaiting-authorization': ['Authorize your payment', 'Awaiting authorization', 'Follow the payment instructions on your phone to complete your order.'],
  processing: ['Payment is processing', 'Processing', 'The provider is processing your payment. Check its status before making another attempt.'],
  verifying: ['Verifying your payment', 'Verification in progress', 'We are waiting for confirmation from the payment provider.'],
  confirmed: ['Payment confirmed', 'Confirmed', 'The payment provider has confirmed this payment.'],
  failed: ['Payment not completed', 'Failed', 'The payment provider reported an unsuccessful attempt.'],
  expired: ['Payment not completed', 'Expired', 'The authorization window has closed. Start a new attempt when you’re ready.'],
  cancelled: ['Payment not completed', 'Cancelled', 'This payment attempt was cancelled. You can choose how to pay again.'],
  unknown: ['Payment status unknown', 'Unresolved', 'We could not verify the latest status. Check it again before trying another payment.'],
};

const failures: Record<FailureReason, string> = {
  declined: 'The provider declined the payment. Check your payment details before trying again.',
  'insufficient-funds': 'The provider reported insufficient funds. Top up or choose another payment method.',
  'provider-unavailable': 'The provider reported that its service was unavailable. Try again or choose another method.',
  other: 'The payment provider reported an unsuccessful attempt.',
};

export function PaymentStatus({ attempt, links }: {
  attempt: PaymentAttempt;
  links: { payment: string; verify: string; confirmation: string };
}) {
  const { result } = attempt;
  const [headline, label, description] = messages[result.state];
  const retry = mayStartPayment(result);
  const completed = result.state === 'confirmed';
  const waiting = !retry && ['initiating', 'awaiting-authorization', 'processing', 'verifying'].includes(result.state);
  const Icon = completed ? Check : waiting ? LoaderCircle : CircleAlert;
  return <section className="post-state">
    <div className={`post-state-icon${waiting ? ' post-waiting' : ''}`}><Icon size={25} strokeWidth={1.6} aria-hidden="true" /></div>
    <h1>{headline}</h1>
    <p>{result.state === 'failed' ? failures[result.reason] : description}</p>
    <dl className="post-status-data">
      <div><dt>Current status</dt><dd role="status">{label}</dd></div>
      <div><dt>Payment method</dt><dd>{attempt.method}</dd></div>
      {attempt.maskedPhone && <div><dt>Payment phone</dt><dd>{attempt.maskedPhone}</dd></div>}
      <div><dt>Amount</dt><dd>{formatPrice(attempt.amount)}</dd></div>
      {'id' in result && <div><dt>Payment reference</dt><dd>{result.id}</dd></div>}
      {result.state === 'failed' && result.reference && <div><dt>Payment reference</dt><dd>{result.reference.id}</dd></div>}
      {'expiresAt' in result && result.expiresAt && waiting && <div><dt>Authorization expires</dt><dd>{formatOrderDate(result.expiresAt, true)}</dd></div>}
    </dl>
    <div className="post-state-actions">
      {completed ? <Link className="shopping-primary" href={links.confirmation}>View order confirmation <ArrowRight size={16} aria-hidden="true" /></Link>
        : retry ? <Link className="shopping-primary" href={links.payment}>Try again <ArrowRight size={16} aria-hidden="true" /></Link>
        : <Link className="shopping-primary" href={links.verify}>Check payment status <ArrowRight size={16} aria-hidden="true" /></Link>}
      {retry && <Link className="checkout-link" href={links.payment}>Change payment method</Link>}
      {!completed && <Link className="checkout-link" href="/checkout">Return to Checkout</Link>}
      {!completed && !waiting && <Link className="checkout-link" href="#checkout-support">Contact support</Link>}
    </div>
  </section>;
}
