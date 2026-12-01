import { sentryPrivacy } from './lib/safe-url';

/**
 * Browser error monitoring (ADR-0021): only with `NEXT_PUBLIC_SENTRY_DSN` (a build argument). The SDK is loaded
 * on demand, so pages without it carry none of its code, and nothing personal is sent: no IP address, and every
 * address in an event (the page, its `Referer`, the transaction name, every breadcrumb) goes through the scrubber
 * (`lib/safe-url.ts`), so no token, trip id or handle leaves.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  void import('@sentry/nextjs').then((Sentry) => Sentry.init({ dsn, ...sentryPrivacy() }));
}
