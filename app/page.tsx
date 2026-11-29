import { Storefront } from '../components/home/Storefront';
import { availableImages } from '../lib/storefront-images';

export default function Home() {
  return <Storefront images={availableImages()} />;
}
