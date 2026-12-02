import { notFound } from 'next/navigation';
import {
  LiveCommerceWorkspace,
  type LiveRecord,
} from '../../../../../../components/orders/LiveCommerceWorkspace';
import { readCommerceAdmin } from '../../../../../../lib/orders/backend';

export default async function PackingSlip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const live = await readCommerceAdmin<LiveRecord>('fulfillments/' + encodeURIComponent(id));
  if (!live.live || !live.value) notFound();
  return <LiveCommerceWorkspace area="fulfillment" records={[live.value]} details document />;
}
