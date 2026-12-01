import { editorialRoutes } from '../storefront-config';
import type { Product } from '../catalogue';

export const editorialPhotos = {
  clubs: { src: '/images/storefront/clubs.webp', alt: 'Club supporters gathered on a city street' },
  national: { src: '/images/storefront/national.webp', alt: 'Football supporters in red shirts gathered for a match' },
  retro: { src: '/images/storefront/retro.webp', alt: 'Pelé’s number 10 Brazil jersey on display at the Football Museum' },
  lifestyle: { src: '/images/storefront/lifestyle.webp', alt: 'Football boots on a grass pitch' },
  archive: { src: '/images/storefront/promo.webp', alt: 'Argentina jerseys on display at the National Historical Museum' },
} as const;

type Collection = {
  id: string;
  title: string;
  description: string;
  photo?: keyof typeof editorialPhotos;
  href: string;
  category?: Product['category'];
  status: string;
};

export const collections: readonly Collection[] = [
  { id: 'clubs', title: 'Club jerseys', description: 'The home colours you know by heart. Browse by club or league.', photo: 'clubs', href: '/shop/club-jerseys', category: 'club', status: 'Club jerseys are currently unavailable.' },
  { id: 'national', title: 'National teams', description: 'The colours that come out when the whole country is watching.', photo: 'national', href: '/shop/national-teams', category: 'national', status: 'National team jerseys are currently unavailable.' },
  { id: 'retro', title: 'Retro & legends', description: 'The shirts that bring a season, a player or a single moment back to mind.', photo: 'retro', href: editorialRoutes['retro-jerseys'], category: 'retro', status: 'Retro inventory is coming soon.' },
  { id: 'training', title: 'Training & lifestyle', description: 'Football apparel for the time you spend on and off the pitch.', photo: 'lifestyle', href: '/shop?category=training', category: 'training', status: 'Training inventory is coming soon.' },
  { id: 'new', title: 'New arrivals', description: 'A dedicated place for verified new additions to the catalogue.', href: editorialRoutes['new-arrivals'], status: 'No verified new arrivals yet.' },
];

export const story = [
  { title: 'For the love of the game.', photo: 'national', body: 'The game follows you home. It’s in the replay you watch again, the argument you pick up the next morning and the shirt you reach for on match day. JerseyTZ is a football apparel destination for fans in Tanzania who want to carry that feeling with them.' },
  { title: 'Wear your colours.', photo: 'archive', body: 'A club shirt can say where your loyalties lie. A national shirt can bring a room together. And an old jersey can hold a memory of the first season you followed. What you wear and what you collect tell your own football story.' },
] as const;
