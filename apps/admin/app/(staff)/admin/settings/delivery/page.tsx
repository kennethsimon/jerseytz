import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DeliverySettingsView } from '../../../../../components/delivery/DeliveryViews';
import { SettingsWorkspaceShell } from '../../../../../components/settings/SettingsShell';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Delivery Settings' };

export default async function SettingsDeliveryPage() {
  const { delivery } = await readFullSettingsBundle();
  if (!delivery) notFound();
  return (
    <SettingsWorkspaceShell
      title="Delivery settings"
      description="Shared Tanzania delivery zone defaults, pickup configuration and shipment dispatch rules."
    >
      <DeliverySettingsView initialDelivery={delivery} />
    </SettingsWorkspaceShell>
  );
}
