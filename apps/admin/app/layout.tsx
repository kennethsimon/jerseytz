import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './styles/tokens.css';
import './admin.css';
import './catalogue.css';
import './inventory.css';
import './orders.css';
import './analytics.css';
import './settings.css';
import './styles/refinements.css';
import './styles/motion.css';

const jakarta = localFont({ src: './fonts/plus-jakarta-sans.woff2', variable: '--font-admin', weight: '400 800', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'JerseyTZ Admin', template: '%s · JerseyTZ Admin' },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={jakarta.variable}>{children}</body></html>;
}
