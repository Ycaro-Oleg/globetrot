/** Shared reads, cached by TanStack Query and cleared on sign-out. */
import { startingCurrency, type SupportedLocale } from '@globetrot/i18n';
import { useQuery } from '@tanstack/react-query';
import { readJson } from './storage';
import { CURRENT_TRIP_KEY } from './funnel';
import { useSession } from './session';

export function useTrips(includeArchived = false) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['trips', includeArchived],
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips', {
        params: { query: includeArchived ? { includeArchived: 'true' } : {} },
      });
      if (error || !data) throw new Error('trips');
      return data.trips;
    },
  });
}

/**
 * The trip the app opens on: the one chosen last on this phone, archived or not, else the most recent active one.
 * `loading` lasts until the trips are known, so an empty answer always means there is no trip.
 */
export function useCurrentTrip() {
  const trips = useTrips(true);
  const chosen = useQuery({
    queryKey: ['current-trip-id'],
    networkMode: 'always',
    queryFn: () => readJson<string | null>(CURRENT_TRIP_KEY, null),
  });
  const list = trips.data ?? [];
  const trip =
    list.find((t) => t.id === chosen.data) ?? list.find((t) => t.status !== 'archived') ?? null;
  return {
    trip,
    loading: trips.isPending || chosen.isPending,
    error: trips.error,
    refetch: trips.refetch,
  };
}

export function useMe(enabled = true) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/me');
      if (error || !data) throw new Error('me');
      return data;
    },
  });
}

export function useBilling(enabled = true) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['billing'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/me/billing');
      if (error || !data) throw new Error('billing');
      return data;
    },
  });
}

export function useDestinations(tripId: string | null) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['destinations', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/destinations', {
        params: { path: { id: tripId! } },
      });
      if (error || !data) throw new Error('destinations');
      return data.destinations;
    },
  });
}

/** The days' plan: every place, with its day (or null for the ones without a day). */
export function useDayPlaces(tripId: string | null) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['day-places', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/day-places', {
        params: { path: { id: tripId! } },
      });
      if (error || !data) throw new Error('day-places');
      return data.places;
    },
  });
}

/** The countdown and this week's saving on a trip (ADR-0026). */
export function useHabit(tripId: string | null) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['habit', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/habit', {
        params: { path: { id: tripId! } },
      });
      if (error || !data) throw new Error('habit');
      return data;
    },
  });
}

/**
 * The trip's photos (ADR-0038), asked again when the route changes. They come from other sites through a limited
 * endpoint, so an answer is good for an hour; while the next one arrives the trip keeps the photo it has.
 */
export function useTripPhotos(
  tripId: string | null,
  route: readonly { readonly placeKey: string }[] | undefined,
  language: SupportedLocale,
) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['trip-photos', tripId, language, (route ?? []).map((s) => s.placeKey).join('|')],
    enabled: !!tripId && !!route && route.length > 0,
    staleTime: 60 * 60_000,
    placeholderData: (previous, query) => (query?.queryKey[1] === tripId ? previous : undefined),
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/photos', {
        params: { path: { id: tripId! }, query: { language } },
      });
      if (error || !data) throw new Error('photos');
      return data;
    },
  });
}

/**
 * The person's own currency: what they chose in Settings, else the language's starting currency (ADR-0043). New
 * trips and amounts start in it.
 */
export function useOwnCurrency(locale: string): string {
  const { api } = useSession();
  const preferences = useQuery({
    queryKey: ['preferences'],
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/me/preferences');
      if (error || !data) throw new Error('preferences');
      return data;
    },
  });
  return preferences.data?.currency ?? startingCurrency(locale);
}
