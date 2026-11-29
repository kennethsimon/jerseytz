'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { bagItemKey, readBag, updateBag, type BagItem } from '../../lib/bag';

const key = 'jerseytz-bag-v1';
const BagContext = createContext<{
  items: readonly BagItem[];
  ready: boolean;
  confirmation: { trigger: HTMLElement; item: BagItem } | null;
  confirm: (trigger: HTMLElement, item: BagItem) => void;
  closeConfirmation: () => void;
  add: (item: BagItem) => boolean;
  edit: (key: string, item: BagItem) => boolean;
  setQuantity: (key: string, quantity: number) => boolean;
  remove: (key: string) => BagItem | undefined;
} | null>(null);

export function useBag() {
  const bag = useContext(BagContext);
  if (!bag) throw new Error('BagProvider is required');
  return bag;
}

export function BagProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<BagItem[]>([]);
  const [ready, setReady] = useState(false);
  const [confirmation, setConfirmation] = useState<{ trigger: HTMLElement; item: BagItem } | null>(null);
  const latest = useRef<BagItem[] | null>(null);

  function current() {
    if (latest.current) return latest.current;
    try { latest.current = readBag(localStorage.getItem(key)); }
    catch { latest.current = []; }
    return latest.current;
  }

  useEffect(() => {
    setItems(current());
    setReady(true);
    function sync(event: StorageEvent) {
      if (event.storageArea !== localStorage || (event.key !== key && event.key !== null)) return;
      latest.current = readBag(event.newValue);
      setItems(latest.current);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function commit(next: BagItem[]) {
    latest.current = next;
    setItems(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep the in-session bag. */ }
  }

  function save(item: BagItem, replacing?: string) {
    const next = updateBag(current(), item, replacing);
    if (!next) return false;
    commit(next);
    return true;
  }

  function setQuantity(id: string, quantity: number) {
    const previous = current();
    const item = previous.find(line => bagItemKey(line) === id);
    if (!item || !Number.isSafeInteger(quantity) || quantity < 1) return false;
    if (quantity > item.quantity) return save({ ...item, quantity }, id);
    commit(previous.map(line => line === item ? { ...line, quantity } : line));
    return true;
  }

  function remove(id: string) {
    const previous = current();
    const item = previous.find(line => bagItemKey(line) === id);
    if (item) commit(previous.filter(line => line !== item));
    return item;
  }

  return <BagContext.Provider value={{
    items, ready, confirmation, confirm: (trigger, item) => setConfirmation({ trigger, item }),
    closeConfirmation: () => setConfirmation(null), add: save, edit: (id, item) => save(item, id), setQuantity, remove,
  }}>{children}</BagContext.Provider>;
}
