import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains',
  },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  // Lint runs as a separate workspace command (`pnpm lint`).
  eslint: { ignoreDuringBuilds: true },
  // Playwright is a worker-only runtime dependency; never bundle it into the
  // web server build (it's imported dynamically by the creative renderer).
  serverExternalPackages: ['playwright', 'playwright-core'],
  transpilePackages: [
    '@budgettrellis/ai',
    '@budgettrellis/analytics',
    '@budgettrellis/config',
    '@budgettrellis/content-engine',
    '@budgettrellis/creative-engine',
    '@budgettrellis/database',
    '@budgettrellis/finance',
    '@budgettrellis/queue',
    '@budgettrellis/services',
    '@budgettrellis/shared',
  ],
  experimental: {
    serverActions: {
      bodySizeLimit: '8mb',
    },
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default nextConfig;
