export function commerceProblem(path: string, status?: number, code?: string): string {
  if (status === undefined) return 'We couldn’t connect. Check your connection and try again.';
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status === 401 || status === 403) {
    return path.startsWith('account/')
      ? 'Sign in again to continue.'
      : 'Refresh this page to reconnect to checkout.';
  }
  if (status >= 500) return 'This service is temporarily unavailable. Try again shortly.';
  if (path.startsWith('delivery/'))
    return 'Delivery options couldn’t be loaded. Check your address and try again.';
  if (path.startsWith('checkout/') && status === 409) {
    return 'Your bag or delivery quote changed. Review your bag and request a fresh quote.';
  }
  if (path.startsWith('cart/items') && status === 409) {
    return 'Your selected quantity or size may be unavailable. Review your bag and try again.';
  }
  if (code === 'VALIDATION_ERROR' || status === 400 || status === 422) {
    return 'Check the details you entered and try again.';
  }
  if (status === 404) return 'This item is no longer available. Refresh the page and try again.';
  return 'We couldn’t complete this request. Please try again.';
}
