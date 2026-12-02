import type { CustomerIdentity } from '../auth/service';
import type { DeliveryAddress, TanzanianPhone } from '../checkout/model';
import type { Order } from '../orders/model';

export type CustomerProfile = Readonly<
  Pick<
    CustomerIdentity,
    'firstName' | 'lastName' | 'email' | 'phone' | 'emailVerified' | 'phoneVerified'
  >
>;
export type AddressInput = DeliveryAddress & {
  label: string;
  recipient: string;
  phone: TanzanianPhone;
};
export type CustomerAddress = Readonly<AddressInput & { id: string; isDefault: boolean }>;

export const marketingOptions = {
  releases: 'New jersey releases',
  offers: 'Special offers',
  collections: 'Collection announcements',
  news: 'JerseyTZ news',
} as const;
export type CustomerPreferences = Readonly<Record<keyof typeof marketingOptions, boolean>>;

export type Shipment = Readonly<{
  courier?: string;
  trackingReference?: string;
  estimatedDate?: string;
}>;

export type AccountOrder = Readonly<
  Order & {
    liveOrderId?: string;
    paymentMethod?: string;
    deliveryAddress?: readonly string[];
    shipment?: Shipment;
    receiptHref?: string;
    returnableItemIds?: readonly string[];
  }
>;

export type CustomerDeviceSession = Readonly<{
  id: string;
  deviceLabel: string;
  ipAddress: string | null;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
  isCurrent: boolean;
}>;

export type AccountData = Readonly<{
  profile: CustomerProfile;
  orders: readonly AccountOrder[];
  addresses: readonly CustomerAddress[];
  preferences: CustomerPreferences;
  sessions?: readonly CustomerDeviceSession[];
}>;

export type AccountState = 'ready' | 'loading' | 'error';
