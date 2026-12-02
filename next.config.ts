import type { NextConfig } from 'next';

const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
      "style-src 'self' 'unsafe-inline' https:",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https:",
      "connect-src 'self' https: wss: blob:",
      "media-src 'self' data: blob: https:",
      "worker-src 'self' blob:",
      "frame-src 'self' https:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https:",
      "frame-ancestors 'none'",
    ].join('; '),
  },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The scan uses the camera on our own pages; nothing here uses the microphone or location,
  // and no embedded third party gets any of them.
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), browsing-topics=()' },
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  // Required so PostHog's trailing-slash API endpoints proxy correctly.
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
  // Reverse proxy for PostHog (US cloud) so analytics traffic flows through our
  // own origin and isn't blocked by ad-blockers. Mirrors NEXT_PUBLIC_POSTHOG_HOST=/ingest.
  async rewrites() {
    return [
      { source: '/ingest/static/:path*', destination: 'https://us-assets.i.posthog.com/static/:path*' },
      { source: '/ingest/:path*', destination: 'https://us.i.posthog.com/:path*' },
      // Prebaked try-on hair: served from public/ when the file is present
      // (local dev); otherwise (deploys — *.splat is git-ignored) redirected
      // to S3. Plain-array rewrites run after public files are checked.
      { source: '/prebake/:path*', destination: '/api/prebake/:path*' },
    ];
  },
};

export default nextConfig;
