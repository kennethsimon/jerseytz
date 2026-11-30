import { isAccountPath } from '../account/routes';

export const authRoutes = {
  login: '/login', register: '/register', recovery: '/forgot-password', verify: '/verify', reset: '/reset-password',
} as const;

export type AuthRoute = keyof typeof authRoutes;

const returnPaths = new Set(['/', '/bag', '/wishlist', '/checkout', '/checkout/payment', '/track-order']);
const shopPath = /^\/shop(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){0,3}$/;
const productPath = /^\/products\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function safeReturnPath(value?: string | string[]): string | undefined {
  if (typeof value !== 'string' || value.length > 160 || /[^/a-zA-Z0-9-]/.test(value)) return;
  if (returnPaths.has(value) || shopPath.test(value) || productPath.test(value) || isAccountPath(value)) return value;
}

export function authHref(route: AuthRoute, returnTo?: string | string[]) {
  const destination = safeReturnPath(returnTo);
  return destination ? `${authRoutes[route]}?${new URLSearchParams({ returnTo: destination })}` : authRoutes[route];
}
