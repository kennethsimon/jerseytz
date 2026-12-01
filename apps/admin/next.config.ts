import { resolve } from 'node:path';
import type { NextConfig } from 'next';
import { buildBaselineSecurityHeaders } from '@jerseytz/config';

const workspaceRoot = resolve(import.meta.dirname, '../..');

const nextConfig: NextConfig = {
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  devIndicators: false,
  transpilePackages: [
    '@jerseytz/api-client',
    '@jerseytz/contracts',
    '@jerseytz/domain',
    '@jerseytz/config',
    '@jerseytz/dev-persistence',
  ],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: buildBaselineSecurityHeaders({ app: 'admin' }),
      },
    ];
  },
};

export default nextConfig;
