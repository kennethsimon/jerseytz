import 'server-only';
import { readCustomerSession, type AuthSession } from '../auth/service';
import type { AccountData, AccountOrder, AddressInput, CustomerAddress, CustomerPreferences, CustomerProfile } from './model';

type AccountResult<T> = { ok: true; value: T } | { ok: false; reason: 'validation' | 'network' | 'verification-required' | 'unavailable' };

// Scope all operations to the customer on the server-verified session. Order and
// address references are lookup keys. A change to verified contact information
// must complete the service's verification flow before replacing it.
export interface AccountService {
  readAccount(session: AuthSession): Promise<AccountData>;
  readOrder(session: AuthSession, reference: string): Promise<AccountOrder | null>;
  addAddress(session: AuthSession, input: AddressInput): Promise<AccountResult<CustomerAddress>>;
  updateAddress(session: AuthSession, addressId: string, input: AddressInput): Promise<AccountResult<CustomerAddress>>;
  removeAddress(session: AuthSession, addressId: string): Promise<AccountResult<void>>;
  setDefaultAddress(session: AuthSession, addressId: string): Promise<AccountResult<void>>;
  updateProfile(session: AuthSession, profile: CustomerProfile): Promise<AccountResult<CustomerProfile>>;
  updatePreferences(session: AuthSession, preferences: CustomerPreferences): Promise<AccountResult<void>>;
  changePassword(session: AuthSession, input: { currentPassword: string; password: string }): Promise<AccountResult<void>>;
  signOut(session: AuthSession): Promise<void>;
}

const service: AccountService | undefined = undefined;

export async function openAccount(adapter: AccountService | undefined = service) {
  const session = await readCustomerSession();
  return session && adapter ? { session, service: adapter } : null;
}
