import { describe, expect, it } from 'vitest';
import {
  calculateConfiguredTax,
  clampPurchaseQuantity,
  computeAvailableStock,
  configuredTotal,
  defaultCheckoutConfiguration,
  districtsFor,
  effectiveFlashSaleStatus,
  escapeFormulaSafeCsvCell,
  formatPrice,
  normalizeDiscountCode,
  normalizeMobileMoneyPhone,
  normalizeTanzaniaPhone,
  printSelection,
  projectCustomerSafeTicket,
  quoteDelivery,
  redactSensitiveValues,
  regions,
  serializeSafeJsonLd,
  validateDraft,
  wardsFor,
} from '../src/index.ts';

describe('@jerseytz/domain', () => {
  it('computes integer TZS prices and VAT-inclusive/exclusive taxes without floating-point drift', () => {
    expect(formatPrice(65000)).toContain('65,000');
    expect(configuredTotal(65000, 5000, 2)).toBe(140000);

    const inclusive = calculateConfiguredTax(
      { merchandiseAfterDiscount: 118000, personalizationTotal: 0, deliveryFee: 5000 },
      {
        enabled: true,
        taxBasis: 'merchandise-after-discount',
        rules: [
          {
            id: 'vat-tz',
            name: 'Tanzania VAT',
            ratePct: 18,
            inclusive: true,
            eligibleCategories: ['all'],
            effectiveFrom: '2026-01-01T00:00:00.000Z',
            active: true,
          },
        ],
      },
      '2026-06-01T00:00:00.000Z',
    );
    expect(inclusive.taxAmount).toBe(18000);

    const exclusive = calculateConfiguredTax(
      { merchandiseAfterDiscount: 100000, personalizationTotal: 10000, deliveryFee: 5000 },
      {
        enabled: true,
        taxBasis: 'merchandise-plus-personalization',
        rules: [
          {
            id: 'vat-excl',
            name: 'VAT Exclusive',
            ratePct: 18,
            inclusive: false,
            eligibleCategories: ['all'],
            effectiveFrom: '2026-01-01T00:00:00.000Z',
            active: true,
          },
        ],
      },
      '2026-06-01T00:00:00.000Z',
    );
    expect(exclusive.taxAmount).toBe(19800);
  });

  it('normalizes Tanzanian phone numbers and validates NBS regions, districts, and wards', () => {
    expect(normalizeTanzaniaPhone('0712 345 678')).toBe('+255712345678');
    expect(normalizeTanzaniaPhone('+255 688-112-233')).toBe('+255688112233');
    expect(normalizeTanzaniaPhone('0222112233')).toBe('+255222112233');
    expect(normalizeMobileMoneyPhone('0222112233')).toBeUndefined();
    expect(normalizeMobileMoneyPhone('0754123456')).toBe('+255754123456');
    expect(normalizeTanzaniaPhone('12345')).toBeUndefined();
    expect(normalizeTanzaniaPhone('+254712345678')).toBeUndefined();

    expect(regions.length).toBeGreaterThanOrEqual(30);
    const darDistricts = districtsFor('07');
    expect(darDistricts.some(d => d.id === '07-01')).toBe(true);
    const kinondoniWards = wardsFor('07', '07-01');
    expect(kinondoniWards.length).toBeGreaterThan(0);

    const invalidDraft = validateDraft(
      {
        firstName: 'Amina',
        lastName: 'Juma',
        phone: '0712345678',
        email: 'amina@example.co.tz',
        region: '99',
        district: '99-01',
        ward: '',
        street: '',
        building: '',
        landmark: '',
        instructions: '',
      },
      true,
    );
    expect(invalidDraft.region).toBeDefined();
    expect(invalidDraft.street).toBeDefined();
  });

  it('enforces jersey personalization limits, stock clamping, and delivery quotes', () => {
    const config = { fee: 5000, maxNameLength: 12, minNumber: 1, maxNumber: 99 };
    expect(printSelection(config, 'custom', 'SAMATTA', '10', '').printing).toEqual({
      mode: 'custom',
      name: 'SAMATTA',
      number: '10',
      fee: 5000,
    });
    expect(
      printSelection(config, 'custom', 'TOO LONG JERSEY NAME', '10', '').printing,
    ).toBeUndefined();
    expect(printSelection(config, 'custom', 'SAMATTA', '0', '').printing).toBeUndefined();
    expect(printSelection(config, 'custom', 'SAMATTA', '100', '').printing).toBeUndefined();

    expect(computeAvailableStock(10, 4, 2)).toBe(4);
    expect(computeAvailableStock(2, 5, 0)).toBe(0);
    expect(clampPurchaseQuantity(0, 5)).toBe(1);
    expect(clampPurchaseQuantity(-3, 5)).toBe(1);
    expect(clampPurchaseQuantity(8, 3)).toBe(3);
    expect(clampPurchaseQuantity(2, 0)).toBe(0);

    const standard = defaultCheckoutConfiguration.delivery[0];
    const express = defaultCheckoutConfiguration.delivery[1];
    expect(quoteDelivery(standard, { region: '07', district: '07-01' }, 70000)).toEqual({
      status: 'quoted',
      amount: 5000,
      estimate: 'Same day – 1 business day',
    });
    expect(quoteDelivery(standard, { region: '07', district: '07-01' }, 160000)).toEqual({
      status: 'quoted',
      amount: 0,
      estimate: 'Same day – 1 business day',
    });
    expect(quoteDelivery(express, { region: '02', district: '02-01' }, 70000)).toEqual({
      status: 'unsupported',
    });
  });

  it('enforces flash-sale expiry, JSON-LD script escaping, CSV formula neutralization, and internal-note isolation', () => {
    expect(normalizeDiscountCode('  matchday 10 ')).toBe('MATCHDAY10');
    expect(
      effectiveFlashSaleStatus(
        {
          active: true,
          startAt: '2026-05-01T00:00:00.000Z',
          endAt: '2026-05-02T00:00:00.000Z',
        },
        '2026-05-03T00:00:00.000Z',
      ),
    ).toBe('expired');

    const malicious = {
      '@type': 'Product',
      name: 'Jersey </script><script>alert("xss")</script>',
    };
    const jsonLd = serializeSafeJsonLd(malicious);
    expect(jsonLd).not.toContain('</script>');
    expect(jsonLd).toContain('\\u003c/script\\u003e');
    expect(JSON.parse(jsonLd)).toEqual(malicious);

    expect(escapeFormulaSafeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeFormulaSafeCsvCell('@SUM(1,2)')).toBe('"\'@SUM(1,2)"');

    const redacted = redactSensitiveValues({
      vendorId: 'SELCOM-1',
      webhookSecret: 'whsec_super_secret_value',
      nested: { apiKey: 'secret-123' },
    }) as Record<string, unknown>;
    expect(redacted.vendorId).toBe('SELCOM-1');
    expect(redacted.webhookSecret).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).apiKey).toBe('[REDACTED]');

    const safeTicket = projectCustomerSafeTicket({
      id: 't1',
      reference: 'SUP-1001',
      orderReference: 'JTZ-1001',
      subject: 'Delivery check',
      category: 'delivery-issue',
      status: 'open',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
      resolvedAt: null,
      messages: [
        {
          id: 'm1',
          at: '2026-11-01T00:00:00.000Z',
          kind: 'customer',
          author: 'Amina',
          body: 'Where is my kit?',
        },
        {
          id: 'm2',
          at: '2026-11-01T00:05:00.000Z',
          kind: 'internal-note',
          author: 'Staff',
          body: 'CONFIDENTIAL INTERNAL NOTE',
        },
      ],
    });
    expect(safeTicket.messages).toHaveLength(1);
    expect(JSON.stringify(safeTicket)).not.toContain('CONFIDENTIAL INTERNAL NOTE');
  });
});
