'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { bagItemKey, readBag, type BagItem } from '../../lib/bag';

const key = 'jerseytz-bag-v1';
const BagContext = createContext<{
  items: readonly BagItem[];
  add: (item: BagItem) => boolean;
  remove: (key: string) => void;
} | null>(null);

export function useBag() {
  const bag = useContext(BagContext);
  if (!bag) throw new Error('BagProvider is required');
  return bag;
}

export function BagProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<BagItem[]>([]);
  const latest = useRef<BagItem[] | null>(null);

  function current() {
    if (latest.current) return latest.current;
    try { latest.current = readBag(localStorage.getItem(key)); }
    catch { latest.current = []; }
    return latest.current;
  }

  useEffect(() => {
    setItems(current());
    function sync(event: StorageEvent) {
      if (event.key !== key && event.key !== null) return;
      latest.current = readBag(event.newValue);
      setItems(latest.current);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function update(next: BagItem[]) {
    latest.current = next;
    setItems(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep the in-session bag. */ }
  }

  function add(item: BagItem) {
    const previous = current();
    if (item.inventory !== null) {
      const inBag = previous.reduce((sum, line) => line.productId === item.productId && line.editionId === item.editionId && line.variantId === item.variantId
        ? sum + line.quantity : sum, 0);
      if (inBag + item.quantity > item.inventory) return false;
    }
    const id = bagItemKey(item);
    const existing = previous.find(line => bagItemKey(line) === id);
    update(existing ? previous.map(line => line === existing ? { ...item, quantity: line.quantity + item.quantity } : line) : [...previous, item]);
    return true;
  }

  return <BagContext.Provider value={{ items, add, remove: id => update(current().filter(item => bagItemKey(item) !== id)) }}>
    {children}
  </BagContext.Provider>;
}
