import type {
  DeliveryAddress,
  Draft,
  DraftErrors,
  LocationOption,
  TanzanianPhone,
} from '@jerseytz/contracts';
import data from './tanzania-locations.json' with { type: 'json' };

type WardRow = [string, string];
type DistrictRow = [string, string, WardRow[]];
type RegionRow = [string, string, DistrictRow[]];

const rows = data as RegionRow[];
const byRegion = new Map(rows.map(([id, , districts]) => [id, districts]));

export const regions: LocationOption[] = rows.map(([id, label]) => ({ id, label }));

export function districtsFor(region: string): LocationOption[] {
  return byRegion.get(region)?.map(([code, label]) => ({ id: `${region}-${code}`, label })) ?? [];
}

export function wardsFor(region: string, district: string): LocationOption[] {
  const row = byRegion.get(region)?.find(([code]) => district === `${region}-${code}`);
  return row?.[2].map(([code, label]) => ({ id: `${district}-${code}`, label })) ?? [];
}

/**
 * TCRA national numbering plan format normalization (+255XXXXXXXXX).
 * Validates mobile (6/7) and geographic (22-28) numbers without carrier lock-in.
 */
export function normalizeTanzaniaPhone(input: string): TanzanianPhone | undefined {
  const value = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(value)) return undefined;
  const compact = value.replace(/[\s().-]/g, '');
  const local = compact.replace(/^(?:\+255|000255|00255|255|0)(?=\d{9}$)/, '');
  if (/^(?:[67]\d{8}|2[2-8]\d{7})$/.test(local)) return `+255${local}`;
  return undefined;
}

export function normalizeMobileMoneyPhone(input: string): TanzanianPhone | undefined {
  const phone = normalizeTanzaniaPhone(input);
  return phone && /^\+255[67]/.test(phone) ? phone : undefined;
}

export function normalizeTzPhone(input: string): string {
  return normalizeTanzaniaPhone(input) ?? '';
}

export const emptyDraft: Draft = {
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  region: '',
  district: '',
  ward: '',
  street: '',
  building: '',
  landmark: '',
  instructions: '',
};

export function validateDeliveryAddress(
  address: DeliveryAddress,
): Partial<Record<keyof DeliveryAddress, string>> {
  const errors: Partial<Record<keyof DeliveryAddress, string>> = {};
  if (!regions.some(option => option.id === address.region)) {
    errors.region = 'Select a region in Tanzania.';
  }
  if (!districtsFor(address.region).some(option => option.id === address.district)) {
    errors.district = 'Select a district in your region.';
  }
  if (
    address.ward &&
    !wardsFor(address.region, address.district).some(option => option.id === address.ward)
  ) {
    errors.ward = 'Select a ward in your district.';
  }
  if (!address.street.trim()) {
    errors.street = 'Enter your street or area.';
  }
  return errors;
}

export function validateDraft(draft: Draft, requiresAddress: boolean): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.firstName.trim()) errors.firstName = 'Enter your first name.';
  if (!draft.lastName.trim()) errors.lastName = 'Enter your last name.';
  if (!draft.phone.trim()) {
    errors.phone = 'Enter a phone number for delivery updates.';
  } else if (!normalizeTanzaniaPhone(draft.phone)) {
    errors.phone = 'Enter a valid Tanzanian number, such as 0712 345 678.';
  }
  if (draft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
    errors.email = 'Enter an email address in the correct format.';
  }
  if (requiresAddress) Object.assign(errors, validateDeliveryAddress(draft));
  return errors;
}
