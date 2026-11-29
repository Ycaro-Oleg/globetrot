import type { captureRequestError } from '@sentry/nextjs';
import { scrubBreadcrumb, scrubErrorEvent } from './lib/safe-url';

/**
 * Server-side error monitoring (ADR-0021): unexpected errors in pages and server actions go to Sentry when
 * `SENTRY_DSN` is set. The SDK loads only then, and sends nothing personal (no cookies, headers or bodies). Next hands
 * `onRequestError` the request's path with its query; every address in an event loses the query string before it
 * is sent, so a list or reset token never leaves.
 */
export async function register() {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0,
    beforeSend: (event) => scrubErrorEvent(event),
    beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
  });
}

export async function onRequestError(...args: Parameters<typeof captureRequestError>) {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.captureRequestError(...args);
}
