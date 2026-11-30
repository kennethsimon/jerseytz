const productImage = (id: string) => `/images/products/${id}.webp`;

export const currency = 'TZS';
export const sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] as const;

export const categories = [
  ['club', 'Club jerseys'], ['national', 'National teams'], ['retro', 'Retro jerseys'], ['training', 'Training apparel'],
] as const;

export const leagues = [
  ['premier-league', 'Premier League'], ['la-liga', 'La Liga'], ['bundesliga', 'Bundesliga'],
  ['serie-a', 'Serie A'], ['ligue-1', 'Ligue 1'], ['tanzania-premier-league', 'Tanzania Premier League'],
] as const;

export const jerseyTypes = [
  ['home', 'Home'], ['away', 'Away'], ['third', 'Third'], ['goalkeeper', 'Goalkeeper'], ['training', 'Training'], ['other', 'Other'],
] as const;

export type Size = typeof sizes[number];
export type Category = typeof categories[number][0];
export type League = typeof leagues[number][0];

export type ProductPhoto = { src: string; view: 'Front' | 'Back' | 'Side' | 'Crest' | 'Fabric' | 'Lifestyle'; alt?: string };
export type SizeVariant = { id: string; size: Size; inventory: number | null; price?: number };
export type Edition = {
  id: string; label: string; price?: number; images?: readonly ProductPhoto[]; variants: readonly SizeVariant[];
};
export type PersonalizationConfig = {
  fee: number; maxNameLength: number; minNumber: number; maxNumber: number;
  allowName?: boolean; allowNumber?: boolean; instructions?: string;
  players?: readonly { name: string; number: string }[];
};

const demoPrinting: PersonalizationConfig = { fee: 5000, maxNameLength: 14, minNumber: 0, maxNumber: 99 };
const demoSizes = sizes.filter(size => size !== 'XXXL');

export type Product = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: Category;
  club: string | null;
  teamSlug: string;
  country: string;
  league: string | null;
  brand: string;
  season: string;
  jerseyType: typeof jerseyTypes[number][0];
  variant: string;
  price: number;
  compareAtPrice: number | null;
  currency: typeof currency;
  images: readonly string[];
  shortDescription?: string;
  seoTitle?: string;
  seoDescription?: string;
  brandLabel?: string;
  leagueLabel?: string;
  editionLabel?: string;
  fit?: string;
  availableSizes: readonly Size[];
  variants: readonly SizeVariant[];
  gallery?: readonly ProductPhoto[];
  editions?: readonly Edition[];
  personalization?: PersonalizationConfig;
  code?: string;
  materialAndCare?: string;
  relatedIds?: readonly string[];
  inventory: number | null;
  featured: boolean;
  createdAt: string | null;
  releasedAt?: string;
  newArrival?: boolean;
};

type DemoProduct = Pick<Product, 'id' | 'name' | 'country' | 'league' | 'brand' | 'season' | 'variant' | 'price'>;

const demoProducts: DemoProduct[] = [
  { id: 'argentina', name: 'Argentina', country: 'Argentina', league: null, season: '2026', variant: 'Home jersey', brand: 'adidas', price: 65000 },
  { id: 'spain', name: 'Spain', country: 'Spain', league: null, season: '2026', variant: 'Home jersey', brand: 'adidas', price: 65000 },
  { id: 'germany', name: 'Germany', country: 'Germany', league: null, season: '2026', variant: 'Home jersey', brand: 'adidas', price: 65000 },
  { id: 'portugal', name: 'Portugal', country: 'Portugal', league: null, season: '2026', variant: 'Home jersey', brand: 'puma', price: 65000 },
  { id: 'barcelona', name: 'FC Barcelona', country: 'Spain', league: 'la-liga', season: '2025/26', variant: 'Authentic home jersey', brand: 'nike', price: 70000 },
  { id: 'real-madrid', name: 'Real Madrid', country: 'Spain', league: 'la-liga', season: '2025/26', variant: 'Authentic home jersey', brand: 'adidas', price: 70000 },
  { id: 'bayern', name: 'Bayern Munich', country: 'Germany', league: 'bundesliga', season: '2025/26', variant: 'Home jersey', brand: 'adidas', price: 65000 },
  { id: 'chelsea', name: 'Chelsea', country: 'England', league: 'premier-league', season: '2025/26', variant: 'Stadium home jersey', brand: 'nike', price: 65000 },
];

export const products: Product[] = demoProducts.map(product => ({
  ...product,
  slug: product.id,
  teamSlug: product.id,
  description: `Explore the ${product.season} ${product.name} ${product.variant.toLowerCase()} in the JerseyTZ catalogue preview.`,
  category: product.league ? 'club' : 'national',
  club: product.league ? product.name : null,
  jerseyType: 'home',
  compareAtPrice: null,
  currency,
  images: [productImage(product.id)],
  // These sizes demonstrate filtering. Inventory has not been supplied.
  availableSizes: demoSizes,
  personalization: demoPrinting,
  variants: demoSizes.map(size => ({ id: `${product.id}-${size}`, size, inventory: null })),
  inventory: null,
  featured: true,
  createdAt: null,
}));

export type Collection = {
  id: 'clubs' | 'national' | 'retro' | 'lifestyle';
  title: string;
  description: string;
  href?: string;
};

export const collections: Collection[] = [
  { id: 'clubs', title: 'Club Jerseys', description: 'Wear your club colours.', href: '/shop/club-jerseys' },
  { id: 'national', title: 'National Teams', description: 'Represent your country.', href: '/shop/national-teams' },
  { id: 'retro', title: 'Retro & Legends', description: 'Kits that tell the story of the game.' },
  { id: 'lifestyle', title: 'Training & Lifestyle', description: 'For on and off the pitch.' },
];

export const brands = [
  ['adidas', 'adidas'], ['nike', 'Nike'], ['puma', 'PUMA'], ['new-balance', 'New Balance'],
  ['umbro', 'Umbro'], ['macron', 'Macron'], ['kappa', 'Kappa'], ['hummel', 'hummel'], ['reebok', 'Reebok'],
] as const;

export const locales = { en: { label: 'English', format: 'en-TZ' }, sw: { label: 'Kiswahili', format: 'sw-TZ' } } as const;
export const defaultLocale = 'en';
const priceFormatter = new Intl.NumberFormat(locales[defaultLocale].format, {
  style: 'currency', currency, currencyDisplay: 'code', maximumFractionDigits: 0,
});

export function formatPrice(amount: number) {
  return priceFormatter.format(amount);
}
