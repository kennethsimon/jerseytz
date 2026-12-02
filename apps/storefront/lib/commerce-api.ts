'use client';

import type { BagItem } from './bag';
import { commerceProblem } from './customer-errors';

export type CommerceCart = {
  items: (BagItem & { id: string; issues: string[]; priceChanged: boolean })[];
};
export type CommerceOrder = {
  id: string;
  reference: string;
  status: string;
  paymentState: string;
  totalTzs: number;
  createdAt: string;
  expiresAt: string;
  subtotalTzs: number;
  printingTzs: number;
  deliveryTzs: number;
  deliveryMethod: string;
  items: {
    id: string;
    title: string;
    slug: string;
    variantId: string;
    size: BagItem['size'];
    edition: string;
    image: string | null;
    quantity: number;
    delivered: boolean;
    unitPriceTzs: number;
    unitPrintingTzs: number;
    printing: BagItem['personalization'] | null;
  }[];
  timeline: { kind: string; createdAt: string }[];
  shipments: { status: string; carrier: string | null; tracking: string | null }[];
};

function cookie(name: string) {
  const value = document.cookie.split('; ').find(part => part.startsWith(name + '='));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : undefined;
}

export async function commerceApi<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  idempotencyKey?: string,
): Promise<T> {
  const authenticated = cookie('jtz_cust_csrf');
  const guest = cookie('jtz_cart_csrf');
  const response = await fetch('/api/v1/' + path, {
    method,
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      ...(data !== undefined && { 'Content-Type': 'application/json' }),
      ...((authenticated || guest) && { 'X-CSRF-Token': authenticated || guest || '' }),
      ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  }).catch(() => {
    throw new Error(commerceProblem(path));
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) {
    throw new Error(commerceProblem(path, response.status, typeof result?.code === 'string' ? result.code : undefined));
  }
  return result as T;
}
