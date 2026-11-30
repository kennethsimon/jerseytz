export const accountSections = {
  overview: { path: '', label: 'Overview', title: 'My account' },
  orders: { path: '/orders', label: 'My Orders', title: 'My orders' },
  wishlist: { path: '/wishlist', label: 'Wishlist', title: 'Wishlist' },
  addresses: { path: '/addresses', label: 'Saved Addresses', title: 'Saved addresses' },
  profile: { path: '/profile', label: 'Personal Information', title: 'Personal information' },
  security: { path: '/security', label: 'Account Security', title: 'Account security' },
  preferences: { path: '/preferences', label: 'Preferences', title: 'Preferences' },
  returns: { path: '/returns', label: 'Returns', title: 'My returns' },
  support: { path: '/support', label: 'Help & Support', title: 'Help and support' },
} as const;

export type AccountSection = keyof typeof accountSections;
export type AccountPage =
  | { section: Exclude<AccountSection, 'wishlist'> }
  | { section: 'orders'; reference: string; tracking: boolean }
  | { section: 'returns'; create: boolean }
  | { section: 'support'; ticketId?: string };

export function accountPage(segments: readonly string[] = []): AccountPage | undefined {
  if (!segments.length) return { section: 'overview' };
  const [section, reference, detail] = segments;
  if (segments.length === 1 && Object.hasOwn(accountSections, section) && section !== 'wishlist' && section !== 'overview') {
    return { section: section as Exclude<AccountSection, 'wishlist' | 'overview'> };
  }
  if (section === 'orders' && reference && /^[a-zA-Z0-9-]{1,68}$/.test(reference) &&
    (segments.length === 2 || (segments.length === 3 && detail === 'track'))) {
    return { section: 'orders', reference, tracking: detail === 'track' };
  }
  if (section === 'returns' && segments.length === 2 && reference === 'new') {
    return { section: 'returns', create: true };
  }
  if (section === 'support' && segments.length === 2 && reference && /^[a-zA-Z0-9-]{1,68}$/.test(reference)) {
    return { section: 'support', ticketId: reference };
  }
}

export function accountHref(section: AccountSection, preview = false) {
  if (section === 'wishlist') return '/wishlist';
  return `${preview ? '/dev/account' : '/account'}${accountSections[section].path}`;
}

export function accountOrderHref(reference: string, preview = false, tracking = false) {
  return `${accountHref('orders', preview)}/${encodeURIComponent(reference)}${tracking ? '/track' : ''}`;
}

export function isAccountPath(value: string) {
  if (value === '/account') return true;
  return value.startsWith('/account/') && Boolean(accountPage(value.slice(9).split('/')));
}
