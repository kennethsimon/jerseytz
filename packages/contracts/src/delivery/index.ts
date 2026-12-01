import type { CurrencyCode } from '../common/index.ts';
import type { PaymentMethod } from '../payments/index.ts';

export type TanzanianPhone = `+255${string}`;
export type LocationOption = { id: string; label: string };

export type DeliveryAddress = {
  region: string;
  district: string;
  ward: string;
  street: string;
  building: string;
  landmark: string;
  instructions: string;
  coordinates?: { latitude: number; longitude: number };
};

export type Contact = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
};

export type Draft = Contact & DeliveryAddress;
export type DraftErrors = Partial<Record<keyof Draft, string>>;

export type DeliveryRate = {
  amount: number;
  estimate?: string;
  freeAbove?: number;
};

export type DeliveryMethod =
  | {
      id: string;
      label: string;
      kind: 'home';
      regionRates?: Readonly<Record<string, DeliveryRate>>;
      districtRates?: Readonly<Record<string, DeliveryRate>>;
      defaultRate?: DeliveryRate;
      supportedRegions?: readonly string[];
    }
  | {
      id: string;
      label: string;
      kind: 'pickup';
      address: string;
      rate?: DeliveryRate;
    };

export type DeliveryQuote =
  | { status: 'pending' | 'unsupported' }
  | { status: 'quoted'; amount: number; estimate?: string };

export type CheckoutQuote = {
  id: string;
  merchandiseDiscount: number;
  delivery: number;
  total: number;
  currency: CurrencyCode;
};

export type CheckoutPolicy = {
  availabilityMode: 'open' | 'browsing-only' | 'checkout-disabled' | 'maintenance';
  availabilityMessage?: string;
  guestCheckoutEnabled: boolean;
  requireEmail: boolean;
  requireWard: boolean;
  allowOrderNotes: boolean;
  requireTermsAcceptance: boolean;
  showMarketingConsent: boolean;
  discountCodesEnabled: boolean;
};

export type CheckoutConfiguration = {
  delivery: readonly DeliveryMethod[];
  payments: readonly PaymentMethod[];
  policy?: CheckoutPolicy;
};
