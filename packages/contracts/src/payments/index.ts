export const paymentLabels = {
  'm-pesa': 'M-Pesa',
  mixx: 'Mixx by Yas',
  airtel: 'Airtel Money',
  halo: 'HaloPesa',
  visa: 'Visa',
  mastercard: 'Mastercard',
  cod: 'Cash on delivery',
} as const;

export type MobileMoneyProvider = 'm-pesa' | 'mixx' | 'airtel' | 'halo';
export type PaymentMethodId = MobileMoneyProvider | 'card' | 'cod' | 'bank-transfer' | 'cash';

export type PaymentMethod =
  | { kind: 'mobile-money'; providers: readonly MobileMoneyProvider[] }
  | { kind: 'card'; networks: readonly ('visa' | 'mastercard')[] }
  | { kind: 'cod' };

export type PaymentReference = { id: string };
export type FailureReason = 'declined' | 'insufficient-funds' | 'provider-unavailable' | 'other';

export type PaymentState =
  | { state: 'initiating' | 'unknown' }
  | (PaymentReference & {
      state:
        | 'awaiting-authorization'
        | 'processing'
        | 'verifying'
        | 'confirmed'
        | 'expired'
        | 'cancelled';
      expiresAt?: string;
    })
  | { state: 'failed'; reason: FailureReason; retryable: boolean; reference?: PaymentReference };
