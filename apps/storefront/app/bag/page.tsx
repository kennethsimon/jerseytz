import type { Metadata } from 'next';
import { BagContents } from '../../components/bag/BagContents';
import { ShoppingHeading } from '../../components/bag/ShoppingUI';

export const metadata: Metadata = { title: 'Shopping Bag | JerseyTZ', robots: { index: false } };

export default function BagPage() {
  return <div className="shell shopping-page shopping-bag">
    <ShoppingHeading title="Your Bag" />
    <BagContents />
  </div>;
}
