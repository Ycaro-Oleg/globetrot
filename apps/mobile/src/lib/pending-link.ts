/**
 * A link opened before there was an account: kept while the person signs up, then the funnel opens it. An invite's
 * token lets whoever holds it join a trip, so that link goes to secure storage and is never logged; a public
 * itinerary is not a secret. Only the two kinds of link the app opens are kept, only the last one, for a day (the
 * confirmation email can take a while).
 */
import { secureDelete, secureGet, secureSet } from './secure-storage';
import { readJson, removeKey, writeJson } from './storage';

const SHARED_KEY = 'globetrot.pending.shared';
const INVITE_KEY = 'globetrot.pending.invite';
export const PENDING_LINK_MS = 24 * 60 * 60 * 1000;

/** A share's slug and an invite's token have the same shape: 128 random bits in base64url (the API's own check). */
export const isLinkId = (value: string) => /^[A-Za-z0-9_-]{22}$/.test(value);
const SHARED = /^\/t\/[A-Za-z0-9_-]{22}$/;
const INVITE = /^\/app\/invite\/[A-Za-z0-9_-]{22}$/;

interface Kept {
  readonly path: string;
  readonly until: number;
}

export const sharedPath = (slug: string) => `/t/${slug}`;
export const invitePath = (token: string) => `/app/invite/${token}`;

/** Forgets whatever was kept, of either kind. */
export async function clearPendingLink(): Promise<void> {
  await Promise.all([
    removeKey(SHARED_KEY).catch(() => undefined),
    secureDelete(INVITE_KEY).catch(() => undefined),
  ]);
}

/** Keeps the link for after the sign-up. Any other path is ignored; storage that fails never blocks the person. */
export async function savePendingLink(path: string, now: number = Date.now()): Promise<void> {
  const kept: Kept = { path, until: now + PENDING_LINK_MS };
  const invite = INVITE.test(path);
  if (!invite && !SHARED.test(path)) return;
  await clearPendingLink();
  try {
    if (invite) await secureSet(INVITE_KEY, JSON.stringify(kept));
    else await writeJson(SHARED_KEY, kept);
  } catch {
    // The link still works from where it was sent.
  }
}

function valid(kept: Kept | null, pattern: RegExp, now: number): string | null {
  if (!kept || typeof kept.path !== 'string' || typeof kept.until !== 'number') return null;
  return kept.until > now && pattern.test(kept.path) ? kept.path : null;
}

/** The app path to open next (`/t/{slug}` or `/app/invite/{token}`), once: reading it forgets it. */
export async function takePendingLink(now: number = Date.now()): Promise<string | null> {
  const [invite, shared] = await Promise.all([
    secureGet(INVITE_KEY)
      .then((raw) => (raw ? (JSON.parse(raw) as Kept) : null))
      .catch(() => null),
    readJson<Kept | null>(SHARED_KEY, null),
  ]);
  await clearPendingLink();
  return valid(invite, INVITE, now) ?? valid(shared, SHARED, now);
}
