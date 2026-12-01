export type StoreAvailabilityMode =
  | 'open'
  | 'browsing-only'
  | 'checkout-disabled'
  | 'maintenance';

export type FeatureFlagsConfiguration = {
  wishlist: boolean;
  customerRegistration: boolean;
  guestCheckout: boolean;
  personalization: boolean;
  discountCodes: boolean;
  flashSales: boolean;
  newsletter: boolean;
  customerPickup: boolean;
  cashOnDelivery: boolean;
};

export type MaintenanceConfiguration = {
  availabilityMode: StoreAvailabilityMode;
  title: string;
  message: string;
  expectedReopenAt: string | null;
  supportContact: string;
};

export type CheckoutModuleSettings = {
  guestCheckoutEnabled: boolean;
  accountRequirement: 'optional' | 'required';
  requirePhone: boolean;
  requireEmail: boolean;
  requireWard: boolean;
  customerPickupEnabled: boolean;
  allowOrderNotes: boolean;
  requireTermsAcceptance: boolean;
  showMarketingConsent: boolean;
  marketingConsentDefaultOptIn: false;
  discountCodesEnabled: boolean;
};

export type TaxRule = {
  id: string;
  name: string;
  ratePct: number;
  inclusive: boolean;
  eligibleCategories: ('all' | 'club' | 'national' | 'retro' | 'training')[];
  effectiveFrom: string;
  active: boolean;
};

export type TaxSettings = {
  enabled: boolean;
  taxBasis:
    | 'merchandise-after-discount'
    | 'merchandise-plus-personalization'
    | 'subtotal-plus-delivery';
  rules: TaxRule[];
};

export type OrderTaxComputation = {
  applied: boolean;
  ruleId: string | null;
  ruleName: string | null;
  ratePct: number;
  inclusive: boolean;
  taxableAmount: number;
  taxAmount: number;
};

/**
 * Strictly non-sensitive storefront configuration projection.
 * Never exposes private business TIN, staff accounts, audit logs, or integration secrets.
 */
export type PublicStoreConfiguration = {
  storeDisplayName: string;
  storeDescription: string;
  contactEmail: string;
  contactPhone: string;
  whatsappPhone: string;
  logoPrimary: string;
  logoAccent: string;
  faviconKey: string;
  defaultSocialImage: string;
  currencyCode: 'TZS';
  timezone: 'Africa/Dar_es_Salaam';
  features: FeatureFlagsConfiguration;
  maintenance: MaintenanceConfiguration;
  checkout: CheckoutModuleSettings;
  customers: {
    registrationEnabled: boolean;
    guestCheckoutEnabled: boolean;
    passwordMinLength: number;
  };
  personalization: {
    enabled: boolean;
    defaultFee: number;
    maxNameLength: number;
    minNumber: number;
    maxNumber: number;
    allowedCharacters: string;
  };
  taxes: TaxSettings;
};
