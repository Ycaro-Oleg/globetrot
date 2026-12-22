import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const config: NextConfig = {
  // Self-contained server output for the Docker image (Railway, ADR-0034).
  output: 'standalone',
  devIndicators: false,
  // Trace files from the monorepo root so workspace packages are included in the standalone output.
  outputFileTracingRoot: path.join(process.cwd(), '../..'),
  // Workspace packages ship TypeScript sources.
  transpilePackages: [
    '@globetrot/api-client',
    '@globetrot/application',
    '@globetrot/domain',
    '@globetrot/i18n',
    '@globetrot/ui',
  ],
  poweredByHeader: false,
  // Baseline security headers on every response. (The map's tile and worker sources make a strict
  // Content-Security-Policy a separate change; `frame-ancestors` alone already stops clickjacking.)
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
          },
          // Browsers ignore it over plain http, so it only takes effect behind TLS in production.
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
      // Someone who has not chosen a language gets one from the request's `Accept-Language` and the edge's country
      // header (i18n/request.ts), so one address answers differently per visitor. Pages need nothing here: each one
      // reads the request, so Next renders it per request and sends it `private, no-store` (and sets their `Vary`
      // itself, replacing any set here). The landing's social image is the exception Next marks `public`, so it
      // says what it depends on.
      ...['/opengraph-image', '/viajar/opengraph-image'].map((source) => ({
        source,
        headers: [{ key: 'Vary', value: 'Accept-Language, CF-IPCountry, User-Agent' }],
      })),
      // Files in `public/` keep their names, so they are cached for a day and refreshed in the background
      // (the hashed `/_next/static` files are already cached for a year by Next).
      ...[
        '/world-halftone-blue.svg',
        '/world-halftone-ink.svg',
        '/world-halftone-sea.svg',
        '/fonts/:path*',
        '/geo/:path*',
        '/imagery/:path*',
      ].map((source) => ({
        source,
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      })),
    ];
  },
};

export default createNextIntlPlugin('./i18n/request.ts')(config);
