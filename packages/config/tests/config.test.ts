import { describe, expect, it } from 'vitest';
import {
  assertProductionSafetyInvariants,
  buildBaselineSecurityHeaders,
  isAdminPreviewEnabled,
  isPaymentSimulationEnabled,
  isSameOriginRequest,
  resolveDevDataDirectory,
  resolveRuntimeEnvironment,
} from '../src/index.ts';

describe('@jerseytz/config', () => {
  it('resolves environments and fails closed if mock flags leak into staging or production', () => {
    expect(resolveRuntimeEnvironment({ NODE_ENV: 'development' })).toBe('development');
    expect(resolveRuntimeEnvironment({ NODE_ENV: 'production' })).toBe('production');
    expect(resolveRuntimeEnvironment({ NODE_ENV: 'production', JERSEYTZ_ENV: 'staging' })).toBe(
      'staging',
    );

    expect(isAdminPreviewEnabled({ NODE_ENV: 'development', JERSEYTZ_ADMIN_PREVIEW: '1' })).toBe(
      true,
    );
    expect(isAdminPreviewEnabled({ NODE_ENV: 'development' })).toBe(false);
    expect(isAdminPreviewEnabled({ NODE_ENV: 'production' })).toBe(false);

    expect(() =>
      assertProductionSafetyInvariants({
        NODE_ENV: 'production',
        JERSEYTZ_ADMIN_PREVIEW: '1',
      }),
    ).toThrow(/JERSEYTZ_ADMIN_PREVIEW=1 is forbidden/);

    expect(() =>
      isPaymentSimulationEnabled({
        NODE_ENV: 'production',
        JERSEYTZ_SIMULATE_PAYMENTS: 'true',
      }),
    ).toThrow(/JERSEYTZ_SIMULATE_PAYMENTS=true is forbidden/);
  });

  it('validates JERSEYTZ_DEV_DATA_DIR and rejects relative paths', () => {
    expect(
      resolveDevDataDirectory('/tmp', { JERSEYTZ_DEV_DATA_DIR: '/var/tmp/jerseytz-test-data' }),
    ).toBe('/var/tmp/jerseytz-test-data');

    expect(() =>
      resolveDevDataDirectory('/tmp', { JERSEYTZ_DEV_DATA_DIR: './relative-data' }),
    ).toThrow(/must be an absolute path/);
  });

  it('builds baseline HTTP security headers including HSTS in production and frame-ancestors none', () => {
    const prodHeaders = buildBaselineSecurityHeaders({ app: 'admin', isProduction: true });
    const map = Object.fromEntries(prodHeaders.map(h => [h.key, h.value]));

    expect(map['X-Content-Type-Options']).toBe('nosniff');
    expect(map['X-Frame-Options']).toBe('DENY');
    expect(map['Referrer-Policy']).toBe('same-origin');
    expect(map['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    expect(map['Strict-Transport-Security']).toContain('max-age=63072000');
  });

  it('validates same-origin mutations across 127.0.0.1 vs localhost dev normalization while rejecting cross-origin requests', () => {
    const validLoopback = new Request('http://localhost:3101/admin-api/storefront', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3101',
        origin: 'http://127.0.0.1:3101',
      },
    });
    expect(isSameOriginRequest(validLoopback)).toBe(true);

    const crossPortAttack = new Request('http://localhost:3101/admin-api/storefront', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3101',
        origin: 'http://127.0.0.1:3100',
      },
    });
    expect(isSameOriginRequest(crossPortAttack)).toBe(false);

    const crossSiteAttack = new Request('https://admin.jerseytz.co.tz/admin-api/storefront', {
      method: 'POST',
      headers: {
        host: 'admin.jerseytz.co.tz',
        origin: 'https://evil.example',
      },
    });
    expect(isSameOriginRequest(crossSiteAttack)).toBe(false);
  });
});
