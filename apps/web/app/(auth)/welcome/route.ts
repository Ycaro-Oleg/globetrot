import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { queueEvents } from '../../../lib/analytics';
import { safeNext } from '../../../lib/safe-next';

/**
 * Where Google sends a brand new account (`newUserCallbackURL`, set by the auth client): it leaves `sign_up` for the
 * next page, as the email form counts it, and goes on to where the person was headed. Someone who opens it by hand
 * counts once per tab at most, and changes nothing else.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  queueEvents(await cookies(), { event: 'sign_up', once: 'google' });
  return NextResponse.redirect(new URL(safeNext(url.searchParams.get('next')), url.origin));
}
