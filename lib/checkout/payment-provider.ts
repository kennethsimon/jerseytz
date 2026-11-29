import type { CheckoutQuote, MobileMoneyProvider, TanzanianPhone } from './model';

export type PaymentReference = { id: string };
export type PaymentState =
  | { state: 'initiating' }
  | (PaymentReference & { state: 'awaiting-authorization' | 'processing' | 'confirmed' | 'expired' | 'cancelled' })
  | { state: 'failed'; code: string; retryable: boolean; reference?: PaymentReference };

export type PaymentInstrument =
  | { kind: 'mobile-money'; provider: MobileMoneyProvider; phone: TanzanianPhone }
  | { kind: 'card' };

// Implement on the server only. Resolve the quote from trusted order data,
// and use the same idempotency key for retries of a single payment attempt.
export interface PaymentProvider {
  initiate(input: {
    orderId: string;
    idempotencyKey: string;
    quote: CheckoutQuote;
    instrument: PaymentInstrument;
  }): Promise<PaymentState>;
  status(reference: PaymentReference): Promise<PaymentState>;
  verify(reference: PaymentReference, orderId: string): Promise<PaymentState>;
}
