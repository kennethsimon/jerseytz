import type { Metadata } from 'next';
import { CheckoutSettingsView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Checkout Settings' };

export default async function CheckoutSettingsPage() {
  const { settings } = await readFullSettingsBundle();
  return <CheckoutSettingsView initialSettings={settings} />;
}
