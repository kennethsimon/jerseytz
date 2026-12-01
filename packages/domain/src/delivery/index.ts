import type {
  CheckoutConfiguration,
  DeliveryAddress,
  DeliveryMethod,
  DeliveryQuote,
  DeliveryRate,
} from '@jerseytz/contracts';

export function quoteDelivery(
  method: DeliveryMethod | undefined,
  address: Pick<DeliveryAddress, 'region' | 'district'>,
  subtotal = 0,
): DeliveryQuote {
  if (!method) return { status: 'pending' };
  if (method.kind === 'home' && (!address.region || !address.district))
    return { status: 'pending' };
  if (
    method.kind === 'home' &&
    method.supportedRegions &&
    !method.supportedRegions.includes(address.region)
  ) {
    return { status: 'unsupported' };
  }
  const rate =
    method.kind === 'pickup'
      ? method.rate
      : (method.districtRates?.[address.district] ??
        method.regionRates?.[address.region] ??
        method.defaultRate);
  if (!rate || !Number.isSafeInteger(rate.amount) || rate.amount < 0) return { status: 'pending' };
  const amount = rate.freeAbove !== undefined && subtotal >= rate.freeAbove ? 0 : rate.amount;
  return { status: 'quoted', amount, estimate: rate.estimate };
}

const majorCityRate: DeliveryRate = {
  amount: 12000,
  estimate: '2–3 business days',
  freeAbove: 200000,
};
const zanzibarRate: DeliveryRate = { amount: 15000, estimate: '2–4 business days' };

export const defaultCheckoutConfiguration: CheckoutConfiguration = {
  delivery: [
    {
      id: 'standard-delivery',
      label: 'Standard delivery',
      kind: 'home',
      districtRates: {
        '07-01': { amount: 5000, estimate: 'Same day – 1 business day', freeAbove: 150000 },
        '07-02': { amount: 5000, estimate: 'Same day – 1 business day', freeAbove: 150000 },
        '07-05': { amount: 5000, estimate: 'Same day – 1 business day', freeAbove: 150000 },
        '07-03': { amount: 7000, estimate: 'Same day – 1 business day', freeAbove: 150000 },
        '07-04': { amount: 7000, estimate: 'Same day – 1 business day', freeAbove: 150000 },
      },
      regionRates: {
        '07': { amount: 6000, estimate: 'Same day – 1 business day', freeAbove: 150000 },
        '06': { amount: 8000, estimate: '1–2 business days' },
        '02': majorCityRate,
        '01': majorCityRate,
        '03': majorCityRate,
        '12': majorCityRate,
        '05': majorCityRate,
        '19': majorCityRate,
        '04': majorCityRate,
        '53': zanzibarRate,
        '51': zanzibarRate,
        '52': zanzibarRate,
        '54': zanzibarRate,
        '55': zanzibarRate,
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
