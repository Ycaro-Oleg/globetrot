/**
 * Stamps earned by making a trip on the server (from an example or a suggested plan) are handed to the next page
 * through a short-lived cookie, never the address (an address can be shared, and a celebration must not be faked
 * on someone else's screen). The app's frame reads it once on the trip's first page, celebrates and clears it.
 */
export const EARNED_STAMPS_COOKIE = 'globetrot.stamps_earned';

/** What the cookie holds: the trip and its stamps, `<trip id>:<key>,<key>`. */
export function earnedStampsValue(tripId: string, keys: readonly string[]): string | null {
  const clean = keys.filter((key) => /^[a-z]+$/.test(key));
  return clean.length > 0 && /^[0-9a-f-]+$/i.test(tripId) ? `${tripId}:${clean.join(',')}` : null;
}

/** Cookie settings: readable by the page (which clears it), gone within five minutes either way. */
export const EARNED_STAMPS_OPTIONS = {
  httpOnly: false,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 300,
};

/** The stamps waiting for `tripId` in a `document.cookie` string, or none. */
export function readEarnedStamps(cookie: string, tripId: string): string[] {
  const raw = cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${EARNED_STAMPS_COOKIE}=`));
  if (!raw) return [];
  const value = decodeURIComponent(raw.slice(EARNED_STAMPS_COOKIE.length + 1));
  const at = value.lastIndexOf(':');
  if (at < 0 || value.slice(0, at) !== tripId) return [];
  return value
    .slice(at + 1)
    .split(',')
    .filter(Boolean);
}
