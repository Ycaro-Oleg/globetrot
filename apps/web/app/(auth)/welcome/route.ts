import { cookies } from 'next/headers';
import { queueEvents } from '../../../lib/analytics';
import { safeNext } from '../../../lib/safe-next';

/**
 * Where Google sends a brand new account (`newUserCallbackURL`, set by the auth client): it leaves `sign_up` for the
 * next page, as the email form counts it, and goes on to where the person was headed. Someone who opens it by hand
 * counts once per tab at most, and changes nothing else. The address it sends to is a path: behind the proxy the
 * request's own host is the server's internal one, never the site's.
 */
export async function GET(request: Request) {
  const next = new URL(request.url).searchParams.get('next');
  queueEvents(await cookies(), { event: 'sign_up', once: 'google' });
  return new Response(null, { status: 307, headers: { Location: safeNext(next) } });
}
