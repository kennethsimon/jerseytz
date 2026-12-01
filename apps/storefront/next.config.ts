import { resolve } from 'node:path';
import type { NextConfig } from 'next';
import { buildBaselineSecurityHeaders } from '@jerseytz/config';

const workspaceRoot = resolve(import.meta.dirname, '../..');

const nextConfig: NextConfig = {
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  transpilePackages: [
    '@jerseytz/api-client',
    '@jerseytz/contracts',
    '@jerseytz/domain',
    '@jerseytz/config',
    '@jerseytz/dev-persistence',
  ],
  async redirects() {
    return [
      {
        source: '/faq',
        destination: '/help',
        permanent: true,
      },
    ];
  },
  async headers() {
    const baseline = buildBaselineSecurityHeaders({ app: 'storefront' });
    const noReferrer = [{ key: 'Referrer-Policy', value: 'no-referrer' }];
    return [
      {
        source: '/:path*',
        headers: baseline,
      },
      {
        source: '/order-confirmation/:path*',
        headers: noReferrer,
      },
      {
        source: '/order/confirmation/:path*',
        headers: noReferrer,
      },
      {
        source: '/track-order/:path*',
        headers: noReferrer,
      },
      {
        source: '/checkout/payment/status/:path*',
        headers: noReferrer,
      },
    ];
  },
};

export default nextConfig;
