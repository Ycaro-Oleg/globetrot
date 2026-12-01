import type { captureRequestError } from '@sentry/nextjs';
import { sentryPrivacy } from './lib/safe-url';

/**
 * Server-side error monitoring (ADR-0021): unexpected errors in pages and server actions go to Sentry when
 * `SENTRY_DSN` is set. The SDK loads only then, and sends nothing personal: no IP address, cookies or bodies, and no
 * header but the `User-Agent` and a scrubbed `Referer`. Next hands `onRequestError` the request's path with its
 * query, and the SDK names events after the request; every address in an event goes through the scrubber
 * (`lib/safe-url.ts`) before it is sent, so no token, trip id or handle leaves.
 */
export async function register() {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    ...sentryPrivacy(),
  });
}

export async function onRequestError(...args: Parameters<typeof captureRequestError>) {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.captureRequestError(...args);
}
