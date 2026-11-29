import type { Metadata } from 'next';
import { BagContents } from '../../components/bag/BagContents';
import '../product.css';

export const metadata: Metadata = { title: 'Shopping Bag | JerseyTZ', robots: { index: false } };

export default function BagPage() {
  return <div className="shell bag-page"><h1>Shopping Bag</h1><BagContents /></div>;
}
