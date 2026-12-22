import { assetLinks } from '../../../lib/app-links';

// Read per request: the owner sets the fingerprints on Railway, without a new image.
export const dynamic = 'force-dynamic';

/** Public: Android reads it when the app is installed, to let it open the links people send (lib/app-links.ts). */
export function GET() {
  return Response.json(assetLinks(), { headers: { 'cache-control': 'public, max-age=300' } });
}
