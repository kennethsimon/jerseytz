import type { Metadata } from 'next';
import { OrderSettingsView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Order Settings' };

export default async function OrderSettingsPage() {
  const { settings } = await readFullSettingsBundle();
  return <OrderSettingsView initialSettings={settings} />;
}
