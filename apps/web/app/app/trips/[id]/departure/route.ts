import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SELECTED_TRIP_COOKIE } from '../../../../../lib/trips';

/**
 * Where the emails of the plan until departure lead (ADR-0044): the plan is on the current trip's page, so this makes
 * the email's trip the current one first. Someone else's trip changes nothing: the app only picks from the person's own.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    (await cookies()).set(SELECTED_TRIP_COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  redirect('/app/trip#departure');
}
