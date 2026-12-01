import 'server-only';

export { resolveDevDataDirectory } from '@jerseytz/config';

export {
  CatalogueError,
  catalogueDirectory,
  localRepository,
  maxMediaBytes,
  readMedia,
  saveMedia,
} from './catalogue/repository.ts';
export { initialCatalogue, type Catalogue } from './catalogue/model.ts';
export { mediaUrl, publishedCatalogue } from './catalogue/public.ts';
export { uploadedMediaKey } from './catalogue/validate.ts';

export { DEFAULT_LOCATION_ID } from './inventory/model.ts';
export { localInventoryRepository } from './inventory/repository.ts';

export {
  customerFullName,
  lineEffectiveUnitPrice,
  type AdminOrder,
} from './orders/model.ts';
export { createOrder, createReturnRequest, OrderError } from './orders/operations.ts';
export { localOrdersRepository } from './orders/repository.ts';

export { sanitizeTicketForCustomer } from './customers/model.ts';
export {
  addSupportMessage,
  createSupportTicket,
  CustomerError,
} from './customers/operations.ts';
export { localCustomersRepository } from './customers/repository.ts';

export { type PaymentMethodId } from './payments/model.ts';
export {
  createPaymentTransaction,
  PaymentError,
  transitionPaymentStatus,
} from './payments/operations.ts';
export { localPaymentsRepository } from './payments/repository.ts';

export type { DeliveryState } from './delivery/model.ts';
export { localDeliveryRepository } from './delivery/repository.ts';

export {
  evaluateBasketDiscounts,
  initialDiscountsState,
  type EvaluableBasketLine,
} from './discounts/model.ts';
export { recordOrderDiscountRedemptions } from './discounts/operations.ts';
export { localDiscountsRepository } from './discounts/repository.ts';

export {
  activeFlashSaleIdSet,
  effectiveFlashSaleStatus,
  type FlashSale,
  type SubscriptionSource,
} from './marketing/model.ts';
export { MarketingError, subscribeNewsletter } from './marketing/operations.ts';
export { localMarketingRepository } from './marketing/repository.ts';

export {
  isScheduleActive,
  resolveActiveAnnouncements,
} from './storefront/model.ts';
export { localStorefrontRepository } from './storefront/repository.ts';

export {
  calculateConfiguredTax,
  toPublicStoreConfiguration,
  type PublicStoreConfiguration,
} from './settings/model.ts';
export { localSettingsRepository } from './settings/repository.ts';
