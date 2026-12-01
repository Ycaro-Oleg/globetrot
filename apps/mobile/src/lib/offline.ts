/**
 * Reading the current trip without internet (ADR-0027 on the web, here for the app): the trip's data is kept on the
 * phone so the screens open offline. Only the trip's own reads are kept, only while the plan includes it (the free
 * week, a paid plan or a trip pass: not the free plan), for a week, and everything is wiped on sign-out. Never the
 * session token (that stays in secure storage). Writes need a connection.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';

const KEY = 'globetrot.offline.cache';

export const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: KEY,
  throttleTime: 2000,
});

/** The reads worth having offline. */
const KEPT = new Set([
  'trips',
  'destinations',
  'budget',
  'expenses',
  'checklist',
  'habit',
  'me',
  'visas',
]);

let allowed = false;

/** Set from the account's access level: false on the free plan, so nothing is kept there. */
export function setOfflineAllowed(access: string | undefined) {
  allowed = access !== undefined && access !== 'free';
}

export const OFFLINE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export function shouldKeep(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  return allowed && query.state.status === 'success' && KEPT.has(String(query.queryKey[0]));
}

/** On sign-out and when the plan no longer includes it. */
export async function clearOffline(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
