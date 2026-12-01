import Link from 'next/link';

export function Unavailable({ type }: { type: 'payment' | 'order' }) {
  const payment = type === 'payment';
  return <div className="shell checkout-shell post-page">
    <section className="post-state">
      <h1>{payment ? 'Payment status unavailable' : 'Order details unavailable'}</h1>
      <p>{payment ? 'We can’t verify a payment from this link. If you started a payment, contact support before trying again.'
        : 'Order details require verified access. Use a verified order link when available.'}</p>
      <div className="post-state-actions"><Link className="shopping-primary" href={payment ? '/checkout' : '/track-order'}>
        {payment ? 'Return to Checkout' : 'Track Your Order'}
      </Link></div>
    </section>
  </div>;
}
