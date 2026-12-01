import type { Metadata } from 'next';
import Link from 'next/link';
import { ShoppingHeading } from '../../components/bag/ShoppingUI';
import { WishlistContents } from '../../components/bag/WishlistContents';
import { readPublicStorefrontCms } from '../../lib/local-cms';

export const metadata: Metadata = { title: 'Wishlist | JerseyTZ', robots: { index: false } };

export default async function WishlistPage() {
  const cms = await readPublicStorefrontCms();
  if (cms?.storeConfig && !cms.storeConfig.features.wishlist) {
    return (
      <div className="shell shopping-page shopping-wishlist">
        <ShoppingHeading title="Wishlist Unavailable" />
        <p style={{ color: '#52525b', marginBottom: 16 }}>
          Saved jersey wishlists are currently turned off. Browse our collections or add jerseys directly to your shopping bag.
        </p>
        <Link href="/shop" className="shopping-primary" style={{ display: 'inline-flex', padding: '10px 18px' }}>
          Explore Jerseys
        </Link>
      </div>
    );
  }
  return <div className="shell shopping-page shopping-wishlist">
    <ShoppingHeading title="Your Wishlist" />
    <WishlistContents />
  </div>;
}
