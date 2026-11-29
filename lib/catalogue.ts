export type Product = {
  id: string;
  name: string;
  season: string;
  variant: string;
  brand: string;
  group: 'national' | 'club';
  price: number;
};

export const products: Product[] = [
  { id: 'argentina', name: 'Argentina', season: '2026', variant: 'Home jersey', brand: 'adidas', group: 'national', price: 65000 },
  { id: 'spain', name: 'Spain', season: '2026', variant: 'Home jersey', brand: 'adidas', group: 'national', price: 65000 },
  { id: 'germany', name: 'Germany', season: '2026', variant: 'Home jersey', brand: 'adidas', group: 'national', price: 65000 },
  { id: 'portugal', name: 'Portugal', season: '2026', variant: 'Home jersey', brand: 'PUMA', group: 'national', price: 65000 },
  { id: 'barcelona', name: 'FC Barcelona', season: '2025/26', variant: 'Authentic home jersey', brand: 'Nike', group: 'club', price: 70000 },
  { id: 'real-madrid', name: 'Real Madrid', season: '2025/26', variant: 'Authentic home jersey', brand: 'adidas', group: 'club', price: 70000 },
  { id: 'bayern', name: 'Bayern Munich', season: '2025/26', variant: 'Home jersey', brand: 'adidas', group: 'club', price: 65000 },
  { id: 'chelsea', name: 'Chelsea', season: '2025/26', variant: 'Stadium home jersey', brand: 'Nike', group: 'club', price: 65000 },
];

export type Collection = {
  id: 'clubs' | 'national' | 'retro' | 'lifestyle';
  title: string;
  description: string;
  href?: string;
};

export const collections: Collection[] = [
  { id: 'clubs', title: 'Club Jerseys', description: 'Wear your club colours.', href: '#clubs' },
  { id: 'national', title: 'National Teams', description: 'Represent your country.', href: '#national' },
  { id: 'retro', title: 'Retro & Legends', description: 'Kits that tell the story of the game.' },
  { id: 'lifestyle', title: 'Training & Lifestyle', description: 'For on and off the pitch.' },
];

export const brands = [
  ['adidas', 'adidas'], ['nike', 'Nike'], ['puma', 'PUMA'], ['new-balance', 'New Balance'],
  ['umbro', 'Umbro'], ['macron', 'Macron'], ['kappa', 'Kappa'], ['hummel', 'hummel'], ['reebok', 'Reebok'],
] as const;

export const locales = { en: { label: 'English', format: 'en-TZ' }, sw: { label: 'Kiswahili', format: 'sw-TZ' } } as const;
export const defaultLocale = 'en';
export const currency = 'TZS';
const priceFormatter = new Intl.NumberFormat(locales[defaultLocale].format, {
  style: 'currency', currency, currencyDisplay: 'code', maximumFractionDigits: 0,
});

export function formatPrice(amount: number) {
  return priceFormatter.format(amount);
}
