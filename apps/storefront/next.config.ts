import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const workspaceRoot = resolve(import.meta.dirname, '../..');

const nextConfig: NextConfig = {
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  transpilePackages: [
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
};

export default nextConfig;
