/**
 * Reading the current trip without internet (ADR-0027 on the web, here for the app): the trip's data is kept on the
 * phone so the screens open offline. Only the trip's own reads are kept, only while the plan includes it (the free
 * week, a paid plan, or a trip with a pass: not the free plan), for a week, and everything is wiped on sign-out.
 * Never the session token (that stays in secure storage). Writes need a connection.
 *
 * What the plan allows is remembered next to the copy and read before it: a phone that starts without internet does
 * not hear from the server, and must neither lose the copy nor hide it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';
import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client';
import { readJson, removeKey, writeJson } from './storage';

const KEY = 'globetrot.offline.cache';
const ACCESS_KEY = 'globetrot.offline.access';

/** The account's reads worth having offline, kept as soon as one trip is. */
const KEPT_ACCOUNT = new Set(['trips', 'me', 'preferences', 'visas']);
/** The reads of one trip (`[name, tripId, …]`), kept when that trip may be read offline. */
const KEPT_TRIP = new Set([
  'destinations',
  'day-places',
  'departure',
  'habit',
  'trip-photos',
  'budget',
  'savings-history',
  'expenses',
  'group-money',
  'miles',
  'checklist',
]);

/** The plan's facts that decide it, as `GET /v1/me/billing` gives them. */
export interface OfflineAccess {
  readonly access: string;
  readonly passes: readonly { readonly tripId: string }[];
}

/** The last answer known for this account; null until it was read or the server answered. */
let known: OfflineAccess | null = null;

/** Whether the trip may be read offline: the same rule as the web's `offlineAllowed`. */
export function offlineAllowed(access: OfflineAccess | null, tripId: string): boolean {
  if (!access) return false;
  if (['explorer', 'voyager', 'trial'].includes(access.access)) return true;
  return access.passes.some((pass) => pass.tripId === tripId);
}

const keepsAnything = (access: OfflineAccess | null) =>
  access !== null && (offlineAllowed(access, '') || access.passes.length > 0);

/** Records what the server said about the plan. Nothing is kept on the free plan, unless a trip has a pass. */
export async function rememberAccess(billing: OfflineAccess): Promise<void> {
  known = {
    access: billing.access,
    passes: billing.passes.map((pass) => ({ tripId: pass.tripId })),
  };
  await writeJson(ACCESS_KEY, known);
  if (!keepsAnything(known)) await removeKey(KEY);
}

export const OFFLINE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

function keeps(queryKey: readonly unknown[]): boolean {
  const [name, tripId] = queryKey;
  if (KEPT_ACCOUNT.has(String(name))) return keepsAnything(known);
  return KEPT_TRIP.has(String(name)) && typeof tripId === 'string' && offlineAllowed(known, tripId);
}

/** A read whose last refresh failed still holds what it had: that is the copy, so it stays. */
export function shouldKeep(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  return query.state.data !== undefined && query.state.data !== null && keeps(query.queryKey);
}

/**
 * What goes to storage. Writes are delayed, so the plan is asked again here (signing out or losing the plan in the
 * meantime keeps nothing), and a failed refresh is not kept as the state the next start opens on.
 */
function serialize(client: PersistedClient): string {
  const queries = client.clientState.queries
    .filter((query) => keeps(query.queryKey))
    .map((query) => ({
      ...query,
      state: {
        ...query.state,
        status: 'success' as const,
        error: null,
        fetchFailureCount: 0,
        fetchFailureReason: null,
      },
    }));
  return JSON.stringify({ ...client, clientState: { mutations: [], queries } });
}

const store = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: KEY,
  throttleTime: 2000,
  serialize,
});

export const persister: Persister = {
  async restoreClient() {
    known ??= await readJson<OfflineAccess | null>(ACCESS_KEY, null);
    return keepsAnything(known) ? store.restoreClient() : undefined;
  },
  persistClient(client) {
    // Not known yet: leave the copy as it is.
    return known && keepsAnything(known) ? store.persistClient(client) : undefined;
  },
  removeClient: () => store.removeClient(),
};

/** On sign-out: the copy and what is known about the plan. */
export async function clearOffline(): Promise<void> {
  known = null;
  await Promise.all([removeKey(KEY), removeKey(ACCESS_KEY)]);
}
