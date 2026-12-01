import { brands, categories, jerseyTypes, leagues, type Product } from './catalogue';

export const searchLimit = 120;

export function cleanSearch(value: string) {
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, searchLimit).trimEnd();
}

export function normalizeSearch(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const translations: Record<string, string> = {
  jezi: 'jersey', jerseys: 'jersey', kit: 'jersey', kits: 'jersey', shirts: 'jersey', shirt: 'jersey',
  nyumbani: 'home', ugenini: 'away', klabu: 'club', vilabu: 'club', ligi: 'league',
};

function queryWords(query: string) {
  return normalizeSearch(query)
    .replace(/\btimu (?:ya|za) taifa\b/g, 'national team')
    .split(' ').filter(word => word && word !== 'za' && word !== 'ya')
    .map(word => Object.hasOwn(translations, word) ? translations[word] : word);
}

// Aliases only expand products already associated with the corresponding team.
const teamAliases: Record<string, readonly string[]> = {
  barcelona: ['barca', 'barcelona', 'blaugrana', 'fcb'],
  'real-madrid': ['madrid', 'los blancos', 'rmcf'],
  bayern: ['bayern munchen', 'fc bayern', 'bayern'],
  chelsea: ['cfc', 'the blues'],
  germany: ['deutschland', 'ujerumani'],
  spain: ['espana', 'uhispania'],
  portugal: ['ureno'],
  'simba-sc': ['simba', 'simbasc', 'wanyama'],
  simba: ['simba sc', 'simbasc', 'wanyama'],
  'young-africans': ['yanga', 'yanga sc', 'young africans sc', 'wananchi'],
  yanga: ['young africans', 'young africans sc', 'yanga sc'],
  'azam-fc': ['azam'],
  azam: ['azam fc'],
  tanzania: ['taifa stars', 'tanzania national team'],
};

type SearchIndex = {
  name: string; team: string; words: Set<string>; primary: Set<string>; aliases: Set<string>; aliasPhrases: readonly string[];
};

const indexes = new WeakMap<Product, SearchIndex>();
const wordsOf = (text: string) => queryWords(text);
const labels = {
  category: new Map<string, string>(categories),
  league: new Map<string, string>(leagues),
  brand: new Map<string, string>(brands),
  type: new Map<string, string>(jerseyTypes),
};

function indexFor(product: Product): SearchIndex {
  const cached = indexes.get(product);
  if (cached) return cached;
  const name = normalizeSearch(product.name);
  const team = normalizeSearch(product.club ?? product.country);
  const primary = new Set(wordsOf([name, team, product.teamSlug].join(' ')));
  const identity = [product.teamSlug, product.club ?? product.name]
    .map(value => normalizeSearch(value).replaceAll(' ', '-'));
  const aliasPhrases = [...new Set(identity.flatMap(key => Object.hasOwn(teamAliases, key) ? teamAliases[key] : []))].map(normalizeSearch);
  const attributes = [
    product.country, product.season, product.variant, product.jerseyType,
    product.leagueLabel ?? labels.league.get(product.league ?? ''), product.brandLabel ?? labels.brand.get(product.brand),
    labels.category.get(product.category), labels.type.get(product.jerseyType),
    ...product.editions?.map(edition => edition.label) ?? [],
    product.category === 'national' ? 'national team' : undefined,
    product.category === 'club' ? 'club team' : undefined,
    'jersey',
  ];
  const index = {
    name, team, primary, aliasPhrases,
    words: new Set([...primary, ...attributes.flatMap(value => value ? wordsOf(value) : []), ...wordsOf(product.description)]),
    aliases: new Set(aliasPhrases.flatMap(wordsOf)),
  };
  indexes.set(product, index);
  return index;
}

function near(word: string, candidate: string) {
  const limit = word.length >= 7 ? 2 : 1;
  if (word.length < 4 || candidate.length < 4 || Math.abs(word.length - candidate.length) > limit ||
    /\d/.test(word + candidate) || word[0] !== candidate[0]) return false;

  let previous = Array.from({ length: candidate.length + 1 }, (_, index) => index);
  let beforePrevious = previous;
  for (let i = 1; i <= word.length; i++) {
    const row = [i];
    for (let j = 1; j <= candidate.length; j++) {
      const cost = word[i - 1] === candidate[j - 1] ? 0 : 1;
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && word[i - 1] === candidate[j - 2] && word[i - 2] === candidate[j - 1]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous[candidate.length] <= limit;
}

function score(index: SearchIndex, phrase: string, words: readonly string[]) {
  if (phrase === index.name) return 1000;
  if (phrase === index.team) return 950;
  if (index.name.startsWith(phrase)) return 900;
  if (index.team.startsWith(phrase)) return 850;

  let total = 0;
  let fuzzy = 0;
  let alias = false;
  for (const word of words) {
    if (index.primary.has(word)) total += 18;
    else if (index.words.has(word)) total += 10;
    else if (word.length >= 2 && [...index.words].some(candidate => candidate.startsWith(word))) total += 6;
    else if (index.aliases.has(word)) { total += 4; alias = true; }
    else if (!fuzzy && [...index.primary, ...index.aliases].some(candidate => near(word, candidate))) fuzzy += 1;
    else return 0;
  }

  const tier = fuzzy ? 100 : alias || index.aliasPhrases.includes(phrase) ? 200 : words.length > 1 ? 400 : 300;
  return tier + total / words.length;
}

const alphabetical = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function searchProducts(items: readonly Product[], query: string): Product[] {
  if (!cleanSearch(query)) return [...items];
  const phrase = normalizeSearch(cleanSearch(query));
  const words = [...new Set(queryWords(phrase))];
  if (!words.length) return [];
  return items.map(product => ({ product, score: score(indexFor(product), phrase, words) }))
    .filter(match => match.score > 0)
    .sort((a, b) => b.score - a.score || alphabetical.compare(a.product.name, b.product.name) || alphabetical.compare(a.product.id, b.product.id))
    .map(match => match.product);
}

export function searchHref(query: string) {
  const value = cleanSearch(query);
  return value ? `/search?${new URLSearchParams({ q: value })}` : '/search';
}

// Only catalogue words (including supported aliases) are retained on the device.
export function isRecentSearch(value: string, items: readonly Product[]) {
  const words = queryWords(value);
  if (!words.length || words.length > 6 || !/^[\p{L}\p{M}\p{N}\s/'’-]+$/u.test(value)) return false;
  return words.every(word => items.some(product => {
    const { words, aliases } = indexFor(product);
    return words.has(word) || aliases.has(word);
  }));
}

export type SearchEvent =
  | { type: 'search_opened'; source: 'header' }
  | { type: 'search_submitted' | 'search_results_viewed' | 'search_no_results'; source: 'overlay' | 'results'; resultCount: number }
  | { type: 'search_suggestion_clicked'; kind: 'term' | 'team' | 'league' | 'brand' | 'collection'; entityId?: string }
  | { type: 'search_product_clicked'; productId: string }
  | { type: 'search_filter_applied'; filter: string };

export interface SearchSource {
  find(query: string, options: { signal: AbortSignal; limit: number; cursor?: string; filters?: Readonly<Record<string, readonly string[]>> }):
    Promise<{ products: readonly Product[]; total: number; nextCursor?: string }>;
}
