import type { Metadata } from 'next';
import { PaymentSelection } from '../../../../components/orders/PaymentSelection';

export const metadata: Metadata = { title: 'Payment | JerseyTZ' };

export default function PaymentPage() {
  return <PaymentSelection />;
}
