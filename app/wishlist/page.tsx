import type { Metadata } from 'next';
import { ShoppingHeading } from '../../components/bag/ShoppingUI';
import { WishlistContents } from '../../components/bag/WishlistContents';

export const metadata: Metadata = { title: 'Wishlist | JerseyTZ', robots: { index: false } };

export default function WishlistPage() {
  return <div className="shell shopping-page shopping-wishlist">
    <ShoppingHeading title="Your Wishlist" />
    <WishlistContents />
  </div>;
}
