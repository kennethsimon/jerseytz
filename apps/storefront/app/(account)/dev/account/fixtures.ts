import 'server-only';
import type { AccountData, AccountOrder, CustomerAddress } from '../../../../lib/account/model';
import { lineTotal, orderTotals, type BagItem } from '../../../../lib/bag';
import { currency } from '../../../../lib/catalogue';
import { wardsFor } from '../../../../lib/checkout/tanzania';
import type { TrackingStage } from '../../../../lib/orders/model';

const contact = { name: 'Sample Supporter', maskedEmail: 's•••@example.invalid', maskedPhone: '+255 ••• ••• 000' };
const destination = ['Kinondoni', 'Dar es Salaam'];

const spain: BagItem = {
  productId: 'spain', slug: 'spain', name: 'Spain', image: '/images/products/spain.webp',
  size: 'M', variantId: 'spain-M', editionId: 'standard', edition: 'Home jersey', quantity: 1,
  unitPrice: 65000, currency, inventory: null,
};
const barcelona: BagItem = {
  productId: 'barcelona', slug: 'barcelona', name: 'FC Barcelona', image: '/images/products/barcelona.webp',
  size: 'XL', variantId: 'barcelona-XL', editionId: 'standard', edition: 'Home jersey', quantity: 2,
  unitPrice: 70000, currency, inventory: null, personalization: { mode: 'custom', name: 'SAMPLE', number: '10', fee: 5000 },
};

const major: readonly TrackingStage[] = ['confirmed', 'preparing', 'dispatched', 'out-for-delivery', 'delivered'];
const personalized: readonly TrackingStage[] = ['confirmed', 'preparing', 'personalizing', 'ready', 'dispatched', 'out-for-delivery', 'delivered'];

function example(reference: string, date: string, status: Pick<AccountOrder, 'status' | 'payment' | 'fulfillment'>,
  lines: readonly BagItem[], stageCount = 0): AccountOrder {
  const delivery = 4000;
  const plannedStages = lines.some(line => line.personalization) ? personalized : major;
  return {
    reference, createdAt: `2026-03-${date}T09:00:00+03:00`, ...status,
    items: lines.map((line, index) => ({
      id: `${reference}-${index}`,
      product: { productId: line.productId, name: line.name, slug: line.slug, image: line.image, unitPrice: line.unitPrice },
      configuration: { variantId: line.variantId, editionId: line.editionId, edition: line.edition, size: line.size, personalization: line.personalization },
      quantity: line.quantity, total: lineTotal(line),
    })),
    pricing: { ...orderTotals(lines, { delivery }), currency, delivery },
    delivery: { method: 'Home delivery', maskedAddress: destination },
    contact,
    paymentMethod: status.payment === 'paid' || status.payment === 'refunded' ? 'Mobile money · sample' : undefined,
    timeline: plannedStages.slice(0, stageCount).map(stage => ({ stage })), plannedStages,
  };
}

const orders: readonly AccountOrder[] = [
  example('DEMO-JTZ-2405', '28', { status: 'processing', payment: 'paid', fulfillment: 'dispatched' }, [spain, barcelona], 5),
  example('DEMO-JTZ-2404', '25', { status: 'pending-payment', payment: 'pending', fulfillment: 'unfulfilled' }, [spain]),
  example('DEMO-JTZ-2403', '20', { status: 'processing', payment: 'paid', fulfillment: 'preparing' }, [barcelona], 2),
  example('DEMO-JTZ-2402', '15', { status: 'completed', payment: 'paid', fulfillment: 'delivered' }, [spain], 5),
  example('DEMO-JTZ-2401', '10', { status: 'cancelled', payment: 'refunded', fulfillment: 'unfulfilled' }, [spain]),
];

const ward = wardsFor('07', '07-01').find(option => option.label === 'Msasani')?.id ?? '';
const addresses: readonly CustomerAddress[] = [
  { id: 'sample-home', label: 'Home', recipient: contact.name, phone: '+255700000000', region: '07', district: '07-01', ward,
    street: 'Sample Street', building: 'House 12', landmark: '', instructions: '', isDefault: true },
  { id: 'sample-work', label: 'Work', recipient: contact.name, phone: '+255700000000', region: '07', district: '07-04', ward: '',
    street: 'Example Avenue', building: '', landmark: '', instructions: '', isDefault: false },
];

export const sampleAccount: AccountData = {
  profile: { firstName: 'Amani', lastName: 'Sample', phone: '+255700000000', email: 'amani@example.invalid' },
  orders, addresses, preferences: { releases: false, offers: false, collections: false, news: false },
};
