import argentina from '../public/images/catalogue/argentina.webp';
import germany from '../public/images/catalogue/germany.webp';
import portugal from '../public/images/catalogue/portugal.webp';
import spain from '../public/images/catalogue/spain.webp';
import { clubCrestImages } from './image-paths';

const flags = new Map([['argentina', argentina], ['germany', germany], ['portugal', portugal], ['spain', spain]]);

export function teamArtwork(slug: string, club: boolean, images: ReadonlySet<string>) {
  return club ? clubCrestImages(slug).find(path => images.has(path)) : flags.get(slug);
}
