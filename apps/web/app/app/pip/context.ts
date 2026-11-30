import { cookies } from 'next/headers';
import { apiInternalUrl } from '../../../lib/api-proxy';
import { fetchBilling } from '../../../lib/billing';
import { createServerApiClient, sessionCookieHeader } from '../../../lib/stored-preferences';
import { fetchDestinations, fetchTrips, SELECTED_TRIP_COOKIE } from '../../../lib/trips';
import type { ProposalData } from './actions';

/** What Pip's screens need: the current trip, its stops' names, earlier proposals and the credits left. */
export interface PipContextData {
  readonly trip: { id: string; title: string; currency: string } | null;
  readonly stops: readonly { id: string; name: string }[];
  readonly proposals: readonly ProposalData[];
  readonly credits: number | null;
}

/** The current trip (the one chosen in the switcher, else the first) and what Pip shows about it. */
export async function loadPipContextData(): Promise<PipContextData> {
  const store = await cookies();
  const cookieHeader = sessionCookieHeader(store.getAll());
  if (!cookieHeader) return { trip: null, stops: [], proposals: [], credits: null };
  const options = { cookieHeader, apiUrl: apiInternalUrl() };
  const trips = (await fetchTrips(options)) ?? [];
  const savedId = store.get(SELECTED_TRIP_COOKIE)?.value;
  const trip = trips.find((candidate) => candidate.id === savedId) ?? trips[0] ?? null;
  const billing = await fetchBilling(options);
  if (!trip)
    return { trip: null, stops: [], proposals: [], credits: billing?.credits.total ?? null };
  const [stops, proposals] = await Promise.all([
    fetchDestinations(options, trip.id),
    createServerApiClient(options)
      .GET('/v1/trips/{id}/pip/proposals', { params: { path: { id: trip.id } } })
      .then((r) => r.data?.proposals ?? [])
      .catch(() => [] as ProposalData[]),
  ]);
  return {
    trip: { id: trip.id, title: trip.title, currency: trip.currency },
    stops: (stops ?? []).map((stop) => ({ id: stop.id, name: stop.name })),
    proposals,
    credits: billing?.credits.total ?? null,
  };
}
