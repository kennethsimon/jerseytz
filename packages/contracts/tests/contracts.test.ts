import { describe, expect, it } from 'vitest';
import {
  assertPlainObject,
  defaultHomepageSections,
  PayloadValidationError,
  PERMISSION_IDS,
  products,
  readBoolean,
  readRequiredString,
  readSafeInteger,
  sizes,
} from '../src/index.ts';

describe('@jerseytz/contracts', () => {
  it('exposes all 88 granular administrative permissions and standard jersey sizes', () => {
    expect(PERMISSION_IDS).toHaveLength(88);
    expect(new Set(PERMISSION_IDS).size).toBe(88);
    expect(sizes).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']);
  });

  it('keeps public seed products free of private costPrice or supplier fields', () => {
    expect(products.length).toBeGreaterThan(0);
    for (const product of products) {
      expect(product.currency).toBe('TZS');
      expect('costPrice' in product).toBe(false);
      expect('supplier' in product).toBe(false);
    }
    expect(defaultHomepageSections().length).toBeGreaterThanOrEqual(5);
  });

  it('validates runtime payloads and rejects malformed inputs with PayloadValidationError', () => {
    expect(() => assertPlainObject(null)).toThrow(PayloadValidationError);
    expect(() => assertPlainObject(['array'])).toThrow(PayloadValidationError);

    const obj = assertPlainObject({
      title: '  Simba Matchday  ',
      quantity: 3,
      active: true,
    });
    expect(readRequiredString(obj, 'title', 50)).toBe('Simba Matchday');
    expect(readSafeInteger(obj, 'quantity', { min: 1, max: 10 })).toBe(3);
    expect(readBoolean(obj, 'active')).toBe(true);

    expect(() => readRequiredString(obj, 'missing')).toThrow(PayloadValidationError);
    expect(() => readSafeInteger({ qty: 1.5 }, 'qty')).toThrow(PayloadValidationError);
    expect(() => readSafeInteger({ qty: -1 }, 'qty', { min: 0 })).toThrow(PayloadValidationError);
  });
});
