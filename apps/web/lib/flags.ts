/**
 * Feature flags read from the environment.
 *
 * Read per request (the app's pages are rendered on demand), so one image behaves differently in each
 * environment. A flag is on only for the exact value `true`; anything else, including a missing variable, is off.
 * Documented in docs/engineering/configuration.md.
 */
export function isPipEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return env.FEATURE_PIP === 'true';
}

/**
 * The community (feed, posts, people). Off until there are enough travellers for a feed worth opening: its pages
 * answer 404 and it leaves the navigation. The API keeps its routes; nothing in the app reaches them.
 */
export function isCommunityEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return env.FEATURE_COMMUNITY === 'true';
}

/**
 * The interest list form on the landing and the public itineraries (#192). Off until the owner switches it on
 * (ADR-0037: nothing is collected in production before that). The pages the list emails link to (`/list/confirm`,
 * `/list/unsubscribe`) stay on either way, so emails already sent keep working.
 */
export function isInterestListEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  // Waitlist mode needs the list: it is where every sign-up and plan button leads.
  return env.FEATURE_INTEREST_LIST === 'true' || isWaitlistEnabled(env);
}

/**
 * Waitlist mode (ADR-0045): no new accounts and no payments yet. `/signup` shows the interest list instead of the
 * form, the plan buttons lead there, and the in-app buy buttons are replaced by a note. Existing accounts sign in
 * as before. **Set the same value on the API**, which refuses sign-ups and checkout while it is on.
 */
export function isWaitlistEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return env.FEATURE_WAITLIST === 'true';
}
