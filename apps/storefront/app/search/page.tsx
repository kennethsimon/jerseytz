import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { Catalogue } from '../../components/shop/Catalogue';
import { searchScope } from '../../lib/shop';
import '../shop.css';

export const metadata: Metadata = {
  title: 'Search Jerseys | JerseyTZ',
  description: 'Search the JerseyTZ football jersey catalogue by team, brand or season.',
  robots: { index: false, follow: true },
};

export default async function SearchPage() {
  await connection();
  return <Suspense fallback={<div className="shell support-loading" role="status">Loading jersey search…</div>}>
    <Catalogue scope={searchScope} />
  </Suspense>;
}
