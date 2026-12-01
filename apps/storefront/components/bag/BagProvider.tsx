'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { BasketDiscountEvaluation } from '../../../admin/lib/discounts/model';
import type { Product } from '../../lib/catalogue';
import { bagItemKey, readBagSnapshot, updateBag, type BagItem } from '../../lib/bag';

const key = 'jerseytz-bag-v1';
const promoSessionKey = 'jerseytz-discount-code-v1';

const BagContext = createContext<{
  items: readonly BagItem[];
  ready: boolean;
  unavailable: number;
  discountCode: string;
  discountEval: BasketDiscountEvaluation | null;
  discountPending: boolean;
  applyDiscountCode: (code: string) => Promise<{ applied: boolean; message: string }>;
  removeDiscountCode: () => void;
  confirmation: { trigger: HTMLElement; item: BagItem } | null;
  confirm: (trigger: HTMLElement, item: BagItem) => void;
  closeConfirmation: () => void;
  add: (item: BagItem) => boolean;
  edit: (key: string, item: BagItem) => boolean;
  setQuantity: (key: string, quantity: number) => boolean;
  remove: (key: string) => BagItem | undefined;
  clear: () => void;
} | null>(null);

export function useBag() {
  const bag = useContext(BagContext);
  if (!bag) throw new Error('BagProvider is required');
  return bag;
}

export function BagProvider({ children, products }: { children: React.ReactNode; products?: readonly Product[] }) {
  const [items, setItems] = useState<BagItem[]>([]);
  const [unavailable, setUnavailable] = useState(0);
  const [ready, setReady] = useState(false);
  const [discountCode, setDiscountCode] = useState('');
  const [discountEval, setDiscountEval] = useState<BasketDiscountEvaluation | null>(null);
  const [discountPending, setDiscountPending] = useState(false);
  const [confirmation, setConfirmation] = useState<{ trigger: HTMLElement; item: BagItem } | null>(null);
  const latest = useRef<ReturnType<typeof readBagSnapshot> | null>(null);

  function load() {
    try { latest.current = readBagSnapshot(localStorage.getItem(key), products); }
    catch { latest.current = { items: [], unavailable: 0 }; }
    return latest.current;
  }

  function current() {
    return (latest.current ?? load()).items;
  }

  useEffect(() => {
    const snapshot = load();
    setItems(snapshot.items);
    setUnavailable(snapshot.unavailable);
    try {
      const savedCode = sessionStorage.getItem(promoSessionKey);
      if (savedCode) setDiscountCode(savedCode);
    } catch { /* Ignore storage restrictions. */ }
    setReady(true);
    function sync(event: StorageEvent) {
      if (event.storageArea !== localStorage || (event.key !== key && event.key !== null)) return;
      latest.current = readBagSnapshot(event.newValue, products);
      setItems(latest.current.items);
      setUnavailable(latest.current.unavailable);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [products]);

  async function fetchDiscountEval(currentItems: readonly BagItem[], codeToTest: string): Promise<BasketDiscountEvaluation | null> {
    if (!currentItems.length) {
      setDiscountEval(null);
      return null;
    }
    setDiscountPending(true);
    try {
      const res = await fetch('/api/discounts/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: codeToTest,
          items: currentItems.map(it => ({
            lineId: bagItemKey(it),
            productId: it.productId,
            variantId: it.variantId,
            quantity: it.quantity,
            hasPrint: !!it.personalization,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.evaluation) {
        setDiscountEval(data.evaluation as BasketDiscountEvaluation);
        return data.evaluation as BasketDiscountEvaluation;
      }
      return null;
    } catch {
      return null;
    } finally {
      setDiscountPending(false);
    }
  }

  // Revalidate discounts whenever basket contents or quantities change
  const itemsSignature = JSON.stringify(items.map(it => [bagItemKey(it), it.quantity]));
  useEffect(() => {
    if (!ready) return;
    void fetchDiscountEval(items, discountCode);
  }, [ready, itemsSignature, discountCode]);

  async function applyDiscountCode(rawCode: string): Promise<{ applied: boolean; message: string }> {
    const normalized = rawCode.trim().toUpperCase();
    if (!normalized) return { applied: false, message: 'Enter a discount code.' };
    const evalRes = await fetchDiscountEval(items, normalized);
    if (!evalRes) return { applied: false, message: 'Unable to check discount code right now.' };
    const matchedApplied = evalRes.applied.find(a => a.code === normalized);
    if (matchedApplied) {
      setDiscountCode(normalized);
      try { sessionStorage.setItem(promoSessionKey, normalized); } catch { /* Ignore */ }
      return { applied: true, message: `${matchedApplied.title} (${matchedApplied.summary}) applied.` };
    }
    const reason = evalRes.rejected[0]?.message || `Code "${normalized}" could not be applied to this bag.`;
    return { applied: false, message: reason };
  }

  function removeDiscountCode() {
    setDiscountCode('');
    try { sessionStorage.removeItem(promoSessionKey); } catch { /* Ignore */ }
  }

  function commit(next: BagItem[]) {
    latest.current = { items: next, unavailable: 0 };
    setItems(next);
    setUnavailable(0);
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
    items,
    ready,
    unavailable,
    discountCode,
    discountEval,
    discountPending,
    applyDiscountCode,
    removeDiscountCode,
    confirmation,
    confirm: (trigger, item) => setConfirmation({ trigger, item }),
    closeConfirmation: () => setConfirmation(null),
    add: save,
    edit: (id, item) => save(item, id),
    setQuantity,
    remove,
    clear: () => {
      commit([]);
      removeDiscountCode();
    },
  }}>{children}</BagContext.Provider>;
}
