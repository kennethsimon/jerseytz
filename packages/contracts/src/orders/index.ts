import type { Size } from '../catalogue/index.ts';
import type { CurrencyCode } from '../common/index.ts';

export type PublicOrderStatus = 'pending-payment' | 'confirmed' | 'processing' | 'completed' | 'cancelled';
export type PublicPaymentStatus = 'pending' | 'paid' | 'failed' | 'partially-refunded' | 'refunded';
export type PublicFulfillmentStatus =
  | 'unfulfilled'
  | 'preparing'
  | 'personalizing'
  | 'ready'
  | 'dispatched'
  | 'delivered'
  | 'returned';

export type TrackingStage =
  | 'received'
  | 'confirmed'
  | 'preparing'
  | 'personalizing'
  | 'ready'
  | 'dispatched'
  | 'delivered';

export type PublicOrderLineItem = {
  id: string;
  product: {
    productId: string;
    slug: string;
    name: string;
    image?: string;
    unitPrice: number;
  };
  configuration: {
    variantId: string;
    size: Size;
    edition: string;
    editionId: string;
    personalization?: {
      mode: 'custom' | 'player';
      name: string;
      number: string;
      fee: number;
    };
  };
  quantity: number;
  total: number;
};

/**
 * Customer-facing order projection.
 * Excludes unitCost (COGS), internal notes, staff identifiers, and raw unmasked PII on token views.
 */
export type PublicOrder = {
  reference: string;
  createdAt: string;
  status: PublicOrderStatus;
  payment: PublicPaymentStatus;
  fulfillment: PublicFulfillmentStatus;
  items: PublicOrderLineItem[];
  pricing: {
    currency: CurrencyCode;
    merchandise: number;
    personalization: number;
    discount: number;
    delivery: number;
    total: number;
  };
  contact: {
    name: string;
    maskedPhone?: string;
    maskedEmail?: string;
  };
  delivery: {
    method: string;
    maskedAddress: string[];
    trackingNumber?: string;
  };
  timeline: { stage: TrackingStage; at: string }[];
  plannedStages: TrackingStage[];
};
