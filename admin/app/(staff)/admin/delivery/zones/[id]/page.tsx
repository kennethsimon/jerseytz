import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ZoneForm } from '../../../../../../components/delivery/ZonesAndRatesViews';
import { readDeliveryWorkspace } from '../../../../../../lib/delivery/server';

export const metadata: Metadata = { title: 'Edit delivery zone' };

export default async function EditZonePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { delivery } = await readDeliveryWorkspace();
  const existing = delivery.zones.find(z => z.id === id);
  if (!existing) notFound();
  return <ZoneForm initialDelivery={delivery} existing={existing} />;
}
