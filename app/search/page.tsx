import type { Metadata } from 'next';
import { connection } from 'next/server';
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
  return <Catalogue scope={searchScope} />;
}
