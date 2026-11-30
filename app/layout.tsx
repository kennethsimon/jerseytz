import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { defaultLocale } from '../lib/catalogue';
import { StorefrontShell } from '../components/layout/StorefrontShell';
import { availableImages } from '../lib/storefront-images';
import { readStoreCatalogue } from '../lib/local-catalogue';
import { siteOrigin } from '../lib/support/metadata';
import './globals.css';
import './support.css';
import './shopping.css';
import './search.css';

const inter = localFont({ src: './fonts/inter.woff2', variable: '--font-inter', weight: '100 900', display: 'swap' });
const interTight = localFont({ src: './fonts/inter-tight.woff2', variable: '--font-inter-tight', weight: '100 900', display: 'swap' });

const origin = siteOrigin();

export const metadata: Metadata = {
  ...(origin ? { metadataBase: new URL(origin) } : {}),
  title: 'JerseyTZ | Football Jerseys in Tanzania',
  description: 'Explore national team, club and retro football jerseys at JerseyTZ.',
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const catalogue = await readStoreCatalogue();
  return (
    <html lang={defaultLocale}>
      <body className={`${inter.variable} ${interTight.variable}`}>
        <StorefrontShell catalogue={catalogue} images={availableImages(catalogue)}>{children}</StorefrontShell>
      </body>
    </html>
  );
}
