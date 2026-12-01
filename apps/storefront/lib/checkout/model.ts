import { currency } from '../catalogue';
import { districtsFor, regions, wardsFor } from './tanzania';

export type TanzanianPhone = `+255${string}`;

export function normalizeTanzaniaPhone(input: string): TanzanianPhone | undefined {
  const value = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(value)) return;
  const compact = value.replace(/[\s().-]/g, '');
  const local = compact.replace(/^(?:\+255|000255|00255|255|0)(?=\d{9}$)/, '');
  // TCRA national numbering plan. Validate format, not carrier allocation.
  if (/^(?:[67]\d{8}|2[2-8]\d{7})$/.test(local)) return `+255${local}`;
}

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

export type Contact = { firstName: string; lastName: string; phone: string; email: string };
export type Draft = Contact & DeliveryAddress;
export type DraftErrors = Partial<Record<keyof Draft, string>>;

export const emptyDraft: Draft = {
  firstName: '', lastName: '', phone: '', email: '', region: '', district: '', ward: '',
  street: '', building: '', landmark: '', instructions: '',
};

export function validateDraft(draft: Draft, requiresAddress: boolean): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.firstName.trim()) errors.firstName = 'Enter your first name.';
  if (!draft.lastName.trim()) errors.lastName = 'Enter your last name.';
  if (!draft.phone.trim()) errors.phone = 'Enter a phone number for delivery updates.';
  else if (!normalizeTanzaniaPhone(draft.phone)) errors.phone = 'Enter a valid Tanzanian number, such as 0712 345 678.';
  if (draft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) errors.email = 'Enter an email address in the correct format.';
  if (requiresAddress) Object.assign(errors, validateDeliveryAddress(draft));
  return errors;
}

export function validateDeliveryAddress(address: DeliveryAddress): Partial<Record<keyof DeliveryAddress, string>> {
  const errors: Partial<Record<keyof DeliveryAddress, string>> = {};
  if (!regions.some(option => option.id === address.region)) errors.region = 'Select a region in Tanzania.';
  if (!districtsFor(address.region).some(option => option.id === address.district)) errors.district = 'Select a district in your region.';
  if (address.ward && !wardsFor(address.region, address.district).some(option => option.id === address.ward)) errors.ward = 'Select a ward in your district.';
  if (!address.street.trim()) errors.street = 'Enter your street or area.';
  return errors;
}

export type DeliveryRate = { amount: number; estimate?: string; freeAbove?: number };

export type DeliveryMethod =
  | { id: string; label: string; kind: 'home'; regionRates?: Readonly<Record<string, DeliveryRate>>;
      districtRates?: Readonly<Record<string, DeliveryRate>>; defaultRate?: DeliveryRate; supportedRegions?: readonly string[] }
  | { id: string; label: string; kind: 'pickup'; address: string; rate?: DeliveryRate };

export type DeliveryQuote =
  | { status: 'pending' | 'unsupported' }
  | { status: 'quoted'; amount: number; estimate?: string };

export function quoteDelivery(
  method: DeliveryMethod | undefined,
  address: Pick<DeliveryAddress, 'region' | 'district'>,
  subtotal = 0,
): DeliveryQuote {
  if (!method) return { status: 'pending' };
  if (method.kind === 'home' && (!address.region || !address.district)) return { status: 'pending' };
  if (method.kind === 'home' && method.supportedRegions && !method.supportedRegions.includes(address.region)) return { status: 'unsupported' };
  const rate = method.kind === 'pickup' ? method.rate
    : method.districtRates?.[address.district] ?? method.regionRates?.[address.region] ?? method.defaultRate;
  if (!rate || !Number.isSafeInteger(rate.amount) || rate.amount < 0) return { status: 'pending' };
  const amount = rate.freeAbove !== undefined && subtotal >= rate.freeAbove ? 0 : rate.amount;
  return { status: 'quoted', amount, estimate: rate.estimate };
}

// A future server response resolves promotion rules to discount and delivery amounts.
// Pricing remains an estimate until that authoritative quote exists.
export type CheckoutQuote = {
  id: string;
  merchandiseDiscount: number;
  delivery: number;
  total: number;
  currency: typeof currency;
};

export const paymentLabels = {
  'm-pesa': 'M-Pesa', mixx: 'Mixx by Yas', airtel: 'Airtel Money', halo: 'HaloPesa',
  visa: 'Visa', mastercard: 'Mastercard', cod: 'Cash on delivery',
} as const;

export type MobileMoneyProvider = 'm-pesa' | 'mixx' | 'airtel' | 'halo';
export type PaymentMethod =
  | { kind: 'mobile-money'; providers: readonly MobileMoneyProvider[] }
  | { kind: 'card'; networks: readonly ('visa' | 'mastercard')[] }
  | { kind: 'cod' };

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

const majorCityRate: DeliveryRate = { amount: 12000, estimate: '2–3 business days', freeAbove: 200000 };
const zanzibarRate: DeliveryRate = { amount: 15000, estimate: '2–4 business days' };

export const checkoutConfiguration: CheckoutConfiguration = {
  delivery: [
    {
      id: 'standard-delivery',
      label: 'Standard delivery',
      kind: 'home',
      districtRates: {
        '07-01': { amount: 5000, estimate: 'Same day – 1 business day', freeAbove: 150000 }, // Kinondoni
        '07-02': { amount: 5000, estimate: 'Same day – 1 business day', freeAbove: 150000 }, // Ilala
        '07-05': { amount: 5000, estimate: 'Same day – 1 business day', freeAbove: 150000 }, // Ubungo
        '07-03': { amount: 7000, estimate: 'Same day – 1 business day', freeAbove: 150000 }, // Temeke
        '07-04': { amount: 7000, estimate: 'Same day – 1 business day', freeAbove: 150000 }, // Kigamboni
      },
      regionRates: {
        '07': { amount: 6000, estimate: 'Same day – 1 business day', freeAbove: 150000 }, // Dar es Salaam fallback
        '06': { amount: 8000, estimate: '1–2 business days' }, // Pwani
        '02': majorCityRate, // Arusha
        '01': majorCityRate, // Dodoma
        '03': majorCityRate, // Kilimanjaro
        '12': majorCityRate, // Mbeya
        '05': majorCityRate, // Morogoro
        '19': majorCityRate, // Mwanza
        '04': majorCityRate, // Tanga
        '53': zanzibarRate,  // Mjini Magharibi
        '51': zanzibarRate,  // Kaskazini Unguja
        '52': zanzibarRate,  // Kusini Unguja
        '54': zanzibarRate,  // Kaskazini Pemba
        '55': zanzibarRate,  // Kusini Pemba
      },
      defaultRate: { amount: 15000, estimate: '3–5 business days' },
    },
    {
      id: 'express-delivery',
      label: 'Express delivery (Dar es Salaam)',
      kind: 'home',
      supportedRegions: ['07'],
      districtRates: {
        '07-01': { amount: 10000, estimate: '2–4 hours within Dar es Salaam' },
        '07-02': { amount: 10000, estimate: '2–4 hours within Dar es Salaam' },
        '07-05': { amount: 10000, estimate: '2–4 hours within Dar es Salaam' },
        '07-03': { amount: 12000, estimate: '3–5 hours within Dar es Salaam' },
        '07-04': { amount: 12000, estimate: '3–5 hours within Dar es Salaam' },
      },
      defaultRate: { amount: 10000, estimate: '2–4 hours within Dar es Salaam' },
    },
  ],
  payments: [
    { kind: 'mobile-money', providers: ['m-pesa', 'mixx', 'airtel', 'halo'] },
    { kind: 'card', networks: ['visa', 'mastercard'] },
  ],
};

export function normalizeMobileMoneyPhone(input: string): TanzanianPhone | undefined {
  const phone = normalizeTanzaniaPhone(input);
  return phone && /^\+255[67]/.test(phone) ? phone : undefined;
}
