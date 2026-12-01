import type { CheckoutQuote, MobileMoneyProvider, TanzanianPhone } from './model';

export type PaymentReference = { id: string };
export type FailureReason = 'declined' | 'insufficient-funds' | 'provider-unavailable' | 'other';
export type PaymentState =
  | { state: 'initiating' | 'unknown' }
  | (PaymentReference & { state: 'awaiting-authorization' | 'processing' | 'verifying' | 'confirmed' | 'expired' | 'cancelled'; expiresAt?: string })
  | { state: 'failed'; reason: FailureReason; retryable: boolean; reference?: PaymentReference };

export type PaymentAttempt = Readonly<{
  orderReference: string;
  method: string;
  maskedPhone?: string;
  amount: number;
  result: PaymentState;
}>;

export function mayStartPayment(previous?: PaymentState) {
  return !previous || previous.state === 'expired' || previous.state === 'cancelled' ||
    (previous.state === 'failed' && previous.retryable);
}

export type PaymentInstrument =
  | { kind: 'mobile-money'; provider: MobileMoneyProvider; phone: TanzanianPhone }
  | { kind: 'card' }
  | { kind: 'cash-on-delivery' };

// Server only. Load an authoritative quote and serialize attempts per order.
// A timeout leaves the attempt unresolved until provider reconciliation.
export interface PaymentProvider {
  initiate(input: {
    orderId: string;
    idempotencyKey: string;
    quote: CheckoutQuote;
    instrument: PaymentInstrument;
  }): Promise<PaymentState>;
  status(reference: PaymentReference): Promise<PaymentState>;
  verify(reference: PaymentReference, orderId: string): Promise<PaymentState>;
  // Verify the signature, timestamp and replay window before accepting an event.
  verifyWebhook(input: { rawBody: string; headers: Headers }): Promise<{
    eventId: string;
    reference: PaymentReference;
  } | null>;
}
