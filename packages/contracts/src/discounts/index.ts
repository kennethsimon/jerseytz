export const discountTypes = [
  ['percentage-products', 'Percentage off products'],
  ['fixed-products', 'Fixed amount off products'],
  ['percentage-order', 'Percentage off orders'],
  ['fixed-order', 'Fixed amount off orders'],
  ['buy-x-get-y', 'Buy X, get Y'],
  ['free-delivery', 'Free delivery'],
] as const;

export type DiscountType = (typeof discountTypes)[number][0];

export const discountMethods = [
  ['code', 'Discount code'],
  ['automatic', 'Automatic promotion'],
] as const;

export type DiscountMethod = (typeof discountMethods)[number][0];

export type EffectiveDiscountStatus =
  | 'draft'
  | 'active'
  | 'scheduled'
  | 'expired'
  | 'disabled'
  | 'archived';

export type AppliedOrderDiscountSnapshot = {
  discountId: string;
  code: string;
  title: string;
  method: DiscountMethod;
  type: DiscountType;
  merchandiseDiscount: number;
  deliveryDiscount: number;
  eligibleLineIds: string[];
  summary: string;
};

export type EvaluableBasketLine = {
  lineId: string;
  productId: string;
  variantId: string;
  quantity: number;
  unitPrice: number;
  personalizationFee: number;
};

export type EvaluableCustomerContext = {
  isAuthenticated: boolean;
  customerId?: string;
  segmentIds?: string[];
  completedOrderCount?: number;
};

export type RejectedDiscountFeedback = {
  discountId?: string;
  code?: string;
  title?: string;
  reasonCode:
    | 'invalid-code'
    | 'disabled'
    | 'not-started'
    | 'expired'
    | 'flash-sale-inactive'
    | 'usage-limit-reached'
    | 'customer-usage-limit'
    | 'guest-ineligible'
    | 'customer-ineligible'
    | 'min-subtotal'
    | 'min-quantity'
    | 'no-eligible-items'
    | 'delivery-required'
    | 'incompatible-combination';
  message: string;
};

export type BasketDiscountEvaluation = {
  merchandiseSubtotal: number;
  personalizationSubtotal: number;
  rawSubtotal: number;
  deliveryFee: number;
  merchandiseDiscount: number;
  deliveryDiscount: number;
  totalDiscount: number;
  finalSubtotal: number;
  finalDeliveryFee: number;
  finalTotal: number;
  applied: AppliedOrderDiscountSnapshot[];
  rejected: RejectedDiscountFeedback[];
  ineligibleLineReasons: Record<string, string>;
};
