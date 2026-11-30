import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './admin.css';
import './catalogue.css';
import './inventory.css';
import './orders.css';
import './analytics.css';
import './settings.css';

const inter = localFont({ src: './fonts/inter.woff2', variable: '--font-inter', weight: '100 900', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'JerseyTZ Admin', template: '%s · JerseyTZ Admin' },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={inter.variable}>{children}</body></html>;
}
