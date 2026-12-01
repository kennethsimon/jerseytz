/**
 * Provider-independent Behavioural Analytics & PostHog Integration Boundary for JerseyTZ.
 *
 * Architectural & Privacy Guarantees:
 * 1. Operational/financial reporting NEVER uses PostHog as a ledger; PostgreSQL / shared domain repositories remain authoritative.
 * 2. Disabled automatically when NEXT_PUBLIC_POSTHOG_KEY or NEXT_PUBLIC_POSTHOG_HOST is absent (zero fabricated credentials or visitor counts).
 * 3. Strictly strips PII (names, phones, emails, street addresses, custom jersey printing names, PINs, tokens, support messages).
 * 4. Scrubs email and phone patterns out of search queries before capture.
 * 5. Deduplicates identical event emissions within a sliding window to prevent React StrictMode / rerender duplicates.
 */

export const EVENT_TAXONOMY = [
  'page_viewed',
  'product_viewed',
  'collection_viewed',
  'product_search_performed',
  'search_results_viewed',
  'product_filter_applied',
  'wishlist_item_added',
  'wishlist_item_removed',
  'cart_item_added',
  'cart_item_removed',
  'cart_quantity_updated',
  'personalization_configured',
  'checkout_started',
  'checkout_contact_completed',
  'checkout_delivery_selected',
  'checkout_payment_selected',
  'payment_attempt_started',
  'payment_attempt_failed',
  'order_created',
  'order_payment_confirmed',
  'order_tracking_viewed',
  'customer_registration_started',
  'customer_registration_completed',
  'newsletter_subscription_completed',
  'discount_applied',
  'discount_rejected',
] as const;

export type AnalyticsEventName = typeof EVENT_TAXONOMY[number];

export const CONVERSION_FUNNEL_STEPS = [
  { step: 1, event: 'page_viewed', label: 'Storefront visit' },
  { step: 2, event: 'product_viewed', label: 'Product viewed' },
  { step: 3, event: 'cart_item_added', label: 'Product added to bag' },
  { step: 4, event: 'checkout_started', label: 'Checkout started' },
  { step: 5, event: 'payment_attempt_started', label: 'Payment initiated' },
  { step: 6, event: 'order_payment_confirmed', label: 'Payment confirmed (server-verified)' },
] as const;

const FORBIDDEN_PROPERTY_PATTERN = /^(?:first_?name|last_?name|full_?name|customer_?name|name|phone|mobile|tel|email|address|street|building|landmark|ward|password|pin|otp|token|secret|card|cvv|pan|custom_?name|print_?name|player_?name|raw_?payload|message|body|notes)$/i;

const ALLOWED_SAFE_KEYS = new Set([
  'product_id',
  'variant_id',
  'collection_id',
  'team_id',
  'brand_id',
  'category',
  'size',
  'order_source',
  'currency',
  'device_category',
  'campaign_id',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'checkout_step',
  'payment_method_category',
  'personalization_enabled',
  'search_query',
  'results_count',
  'quantity',
  'path',
  'discount_method',
]);

export function sanitizeSearchQuery(rawQuery: string): string {
  return rawQuery
    .trim()
    // Redact email-like tokens
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    // Redact phone-like digit sequences (7+ digits)
    .replace(/(?:\+?\d[\d\s().-]{6,}\d)/g, '[redacted-phone]')
    .slice(0, 80);
}

export function sanitizeAnalyticsProperties(raw: Record<string, unknown> = {}): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (FORBIDDEN_PROPERTY_PATTERN.test(key)) continue;
    if (!ALLOWED_SAFE_KEYS.has(key)) continue;
    if (value === null || value === undefined) continue;

    if (key === 'search_query' && typeof value === 'string') {
      clean[key] = sanitizeSearchQuery(value);
    } else if (typeof value === 'string') {
      // Never allow accidental email/phone values in string dimensions
      if (/@/.test(value) || /(?:\+?255|0[67])\d{7,}/.test(value.replace(/\D/g, ''))) continue;
      clean[key] = value.slice(0, 120);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === 'boolean') {
      clean[key] = value;
    }
  }
  return clean;
}

export interface BehavioralAnalyticsTransport {
  capture(event: AnalyticsEventName, properties: Record<string, string | number | boolean>): void;
  identify(opaqueCustomerId: string): void;
  reset(): void;
}

export function createBehavioralTracker(options?: {
  enabled?: boolean;
  dedupeWindowMs?: number;
  transport?: BehavioralAnalyticsTransport;
}) {
  const dedupeWindowMs = options?.dedupeWindowMs ?? 2000;
  const recentKeys = new Map<string, number>();

  const publicKey = typeof process !== 'undefined' ? (process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() ?? '') : '';
  const host = typeof process !== 'undefined' ? (process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() ?? '') : '';
  const isConfigured = options?.enabled ?? Boolean(publicKey && host);

  function capture(event: AnalyticsEventName, rawProps: Record<string, unknown> = {}, idempotencyKey?: string): boolean {
    if (!isConfigured) return false;
    const sanitized = sanitizeAnalyticsProperties(rawProps);
    const sig = idempotencyKey || `${event}:${JSON.stringify(sanitized)}`;
    const now = Date.now();

    // Evict expired signatures
    for (const [k, ts] of recentKeys) {
      if (now - ts > dedupeWindowMs) recentKeys.delete(k);
    }
    if (recentKeys.has(sig)) return false;
    recentKeys.set(sig, now);

    options?.transport?.capture(event, sanitized);
    return true;
  }

  function identifyAuthenticatedCustomer(opaqueAccountId: string, hasConsent = true): boolean {
    if (!isConfigured || !hasConsent) return false;
    const cleanId = opaqueAccountId.trim();
    if (!cleanId || /@/.test(cleanId)) return false;
    options?.transport?.identify(cleanId);
    return true;
  }

  function resetIdentity() {
    recentKeys.clear();
    if (isConfigured) options?.transport?.reset();
  }

  return {
    isConfigured,
    capture,
    identifyAuthenticatedCustomer,
    resetIdentity,
    recordPageView: (path: string) => capture('page_viewed', { path }),
    recordProductView: (productId: string, category: string) => capture('product_viewed', { product_id: productId, category, currency: 'TZS' }),
    recordCollectionView: (collectionId: string) => capture('collection_viewed', { collection_id: collectionId }),
    recordSearch: (query: string, resultsCount: number) => capture('product_search_performed', { search_query: query, results_count: resultsCount }),
    recordCartInteraction: (action: 'cart_item_added' | 'cart_item_removed' | 'cart_quantity_updated', productId: string, variantId: string, quantity: number, personalizationEnabled: boolean) =>
      capture(action, { product_id: productId, variant_id: variantId, quantity, personalization_enabled: personalizationEnabled, currency: 'TZS' }),
    recordCheckoutStep: (step: 'checkout_started' | 'checkout_contact_completed' | 'checkout_delivery_selected' | 'checkout_payment_selected') =>
      capture(step, { checkout_step: step }),
  };
}
