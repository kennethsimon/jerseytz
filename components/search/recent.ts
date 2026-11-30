'use client';

import { products } from '../../lib/catalogue';
import { cleanSearch, isRecentSearch, normalizeSearch } from '../../lib/search';

const key = 'jerseytz-recent-searches-v1';
const limit = 5;
const recentLength = 64;
let memory: string[] = [];

export function readRecentSearches() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((query): query is string => typeof query === 'string' && query.length <= recentLength &&
      query === cleanSearch(query) && isRecentSearch(query, products)).slice(0, limit);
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

export function rememberSearch(query: string) {
  const term = cleanSearch(query);
  if (!term || term.length > recentLength || !isRecentSearch(term, products)) return;
  const normalized = normalizeSearch(term);
  save([term, ...readRecentSearches().filter(value => normalizeSearch(value) !== normalized)].slice(0, limit));
}

export function clearRecentSearches() {
  save([]);
}
