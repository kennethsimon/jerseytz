import type { Metadata } from 'next';
import { TrackingForm } from '../../../components/orders/TrackingForm';

export const metadata: Metadata = { title: 'Track Your Order | JerseyTZ' };

export default function TrackOrderPage() {
  return <div className="shell checkout-shell post-page"><TrackingForm /></div>;
}
