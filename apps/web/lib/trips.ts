import { createServerApiClient, type FetchOptions } from './stored-preferences';
import type { paths } from '@globetrot/api-client';

export type TripView =
  paths['/v1/trips']['get']['responses'][200]['content']['application/json']['trips'][number];

export type DestinationView =
  paths['/v1/trips/{id}/destinations']['get']['responses'][200]['content']['application/json']['destinations'][number];

export const SELECTED_TRIP_COOKIE = 'globetrot.selected_trip';

export async function fetchTrips(
  options: FetchOptions,
  includeArchived = false,
): Promise<TripView[] | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips', {
      params: { query: { includeArchived: includeArchived ? 'true' : 'false' } },
    });
    return data?.trips ?? null;
  } catch {
    return null;
  }
}

export type ConnectionView =
  paths['/v1/trips/{id}/connections']['get']['responses'][200]['content']['application/json']['connections'][number];

/** A trip's connections between stops (the route's sequence first), or `null` when they cannot be read. */
export async function fetchConnections(
  options: FetchOptions,
  tripId: string,
): Promise<ConnectionView[] | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/connections', {
      params: { path: { id: tripId } },
    });
    return data?.connections ?? null;
  } catch {
    return null;
  }
}

/** A trip's route in order, or `null` when it cannot be read. */
export async function fetchDestinations(
  options: FetchOptions,
  tripId: string,
): Promise<DestinationView[] | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/destinations', {
      params: { path: { id: tripId } },
    });
    return data?.destinations ?? null;
  } catch {
    return null;
  }
}

export async function fetchTrip(options: FetchOptions, id: string): Promise<TripView | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}', {
      params: { path: { id } },
    });
    return data ?? null;
  } catch {
    return null;
  }
}

export type BudgetData =
  paths['/v1/trips/{id}/budget']['get']['responses'][200]['content']['application/json'];
export type ExpenseData =
  paths['/v1/trips/{id}/expenses']['get']['responses'][200]['content']['application/json']['expenses'][number];

/** The totals and the savings answer of a trip, or `null` when they cannot be read. */
export async function fetchBudget(
  options: FetchOptions,
  tripId: string,
): Promise<BudgetData | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/budget', {
      params: { path: { id: tripId } },
    });
    return data ?? null;
  } catch {
    return null;
  }
}

export type DepartureData =
  paths['/v1/trips/{id}/departure']['get']['responses'][200]['content']['application/json'];

/** What to do until departure, with dates (ADR-0044), or `null` when it cannot be read. */
export async function fetchDeparture(
  options: FetchOptions,
  tripId: string,
): Promise<DepartureData | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/departure', {
      params: { path: { id: tripId } },
    });
    return data ?? null;
  } catch {
    return null;
  }
}

/** A trip's costs, newest first, or `null` when they cannot be read. */
export async function fetchExpenses(
  options: FetchOptions,
  tripId: string,
): Promise<ExpenseData[] | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/expenses', {
      params: { path: { id: tripId } },
    });
    return data?.expenses ?? null;
  } catch {
    return null;
  }
}

export type ChecklistData =
  paths['/v1/trips/{id}/checklist']['get']['responses'][200]['content']['application/json'];

/** A trip's checklists and its readiness stamps, or `null` when they cannot be read. */
export async function fetchChecklist(
  options: FetchOptions,
  tripId: string,
): Promise<ChecklistData | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/checklist', {
      params: { path: { id: tripId } },
    });
    return data ?? null;
  } catch {
    return null;
  }
}

export type DayPlanData =
  paths['/v1/trips/{id}/day-places']['get']['responses'][200]['content']['application/json'];
export type DayPlaceData = DayPlanData['places'][number];

/** The trip's places to see and their days, or `null` when they cannot be read. */
export async function fetchDayPlaces(
  options: FetchOptions,
  tripId: string,
): Promise<DayPlanData | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/day-places', {
      params: { path: { id: tripId } },
    });
    return data ?? null;
  } catch {
    return null;
  }
}

export type VisaData =
  paths['/v1/visas']['get']['responses'][200]['content']['application/json']['visas'][number];

/** The signed-in person's commemorative visas, or `null` when they cannot be read. */
export async function fetchVisas(options: FetchOptions): Promise<VisaData[] | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/visas');
    return data?.visas ?? null;
  } catch {
    return null;
  }
}

export type SavingsHistoryData =
  paths['/v1/trips/{id}/savings/history']['get']['responses'][200]['content']['application/json'];

/** How the trip's savings grew week by week, or `null` when it cannot be read. */
export async function fetchSavingsHistory(
  options: FetchOptions,
  tripId: string,
): Promise<SavingsHistoryData | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/savings/history', {
      params: { path: { id: tripId } },
    });
    return data ?? null;
  } catch {
    return null;
  }
}

export type TripPhotos =
  paths['/v1/trips/{id}/photos']['get']['responses'][200]['content']['application/json'];
export type PlacePhoto = TripPhotos['gallery'][number]['photo'];
export type NotablePlaceView = TripPhotos['stops'][number]['places'][number];

/** The photos that bring a trip to life (ADR-0038), or `null` when they cannot be read: the page shows without. */
export async function fetchTripPhotos(
  options: FetchOptions,
  tripId: string,
  language: 'en' | 'pt-BR',
): Promise<TripPhotos | null> {
  try {
    const { data } = await createServerApiClient(options).GET('/v1/trips/{id}/photos', {
      params: { path: { id: tripId }, query: { language } },
    });
    return data ?? null;
  } catch {
    return null;
  }
}
