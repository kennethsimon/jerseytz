import type { MetadataRoute } from 'next';
import { siteOrigin } from '../lib/support/metadata';

export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/admin-api',
          '/api',
          '/account',
          '/bag',
          '/checkout',
          '/order',
          '/order-confirmation',
          '/track-order/',
          '/login',
          '/register',
          '/verify',
          '/forgot-password',
          '/reset-password',
          '/dev/',
        ],
      },
    ],
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}
