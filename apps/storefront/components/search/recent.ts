'use client';

import { products, type Product } from '../../lib/catalogue';
import { cleanSearch, isRecentSearch, normalizeSearch } from '../../lib/search';

const key = 'jerseytz-recent-searches-v1';
const limit = 5;
const recentLength = 64;
let memory: string[] = [];

export function readRecentSearches(inventory: readonly Product[] = products) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((query): query is string => typeof query === 'string' && query.length <= recentLength &&
      query === cleanSearch(query) && isRecentSearch(query, inventory)).slice(0, limit);
  } catch {
    return memory;
  }
}

function save(terms: string[]) {
  memory = terms;
  try {
    if (terms.length) localStorage.setItem(key, JSON.stringify(terms));
    else localStorage.removeItem(key);
  } catch { /* History remains usable in this tab. */ }
}

export function rememberSearch(query: string, inventory: readonly Product[] = products) {
  const term = cleanSearch(query);
  if (!term || term.length > recentLength || !isRecentSearch(term, inventory)) return;
  const normalized = normalizeSearch(term);
  save([term, ...readRecentSearches(inventory).filter(value => normalizeSearch(value) !== normalized)].slice(0, limit));
}

export function clearRecentSearches() {
  save([]);
}
