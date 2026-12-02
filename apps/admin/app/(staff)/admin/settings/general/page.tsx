import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GeneralSettingsView } from '../../../../../components/settings/BusinessAndCommerceSettingsViews';
import { readFullSettingsBundle } from '../../../../../lib/settings/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'General Settings' };

export default async function GeneralSettingsPage() {
  const { settings, storefront } = await readFullSettingsBundle();
  if (!storefront) notFound();
  return <GeneralSettingsView initialSettings={settings} mediaAssets={storefront.media} />;
}
