import type { Metadata } from 'next';
import { PaymentSelection } from '../../../../components/orders/PaymentSelection';
import { readLocalCheckoutConfiguration } from '../../../../lib/checkout/local-config';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Payment | JerseyTZ' };

export default async function PaymentPage() {
  const configuration = await readLocalCheckoutConfiguration();
  return <PaymentSelection configuration={configuration} />;
}
