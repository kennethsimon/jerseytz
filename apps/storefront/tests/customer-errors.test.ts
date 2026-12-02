import { describe, expect, it } from 'vitest';
import { commerceProblem } from '../lib/customer-errors';

describe('commerce feedback', () => {
  it('suggests a fresh quote when checkout changes', () => {
    expect(commerceProblem('checkout/sessions/id/confirm', 409)).toMatch(/fresh quote/);
  });
  it('explains expired account sessions and rate limits', () => {
    expect(commerceProblem('account/wishlist', 401)).toMatch(/sign in/i);
    expect(commerceProblem('cart/items', 429)).toMatch(/too many/i);
  });
  it('provides safe copy for unknown errors and connectivity problems', () => {
    expect(commerceProblem('cart', 500, 'SECRET_INTERNAL_CODE')).not.toContain('INTERNAL');
    expect(commerceProblem('cart')).toMatch(/couldn’t connect/);
  });
});
