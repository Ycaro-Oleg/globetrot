import { clientConfig } from '../../lib/client-config';

// Read per request: one image serves every environment, and a flag switched on Railway reaches the apps at once.
export const dynamic = 'force-dynamic';

/** Public: the native apps read it at start (ADR-0038). Cached briefly so an app opening does not wait on it. */
export function GET() {
  return Response.json(clientConfig(), {
    headers: { 'cache-control': 'public, max-age=60' },
  });
}
