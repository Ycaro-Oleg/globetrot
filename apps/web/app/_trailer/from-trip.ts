import type { LegMode } from '@globetrot/domain';
import type { SharedTrip } from '../../lib/shared-trip';
import type { BudgetData, DestinationView, PlacePhoto, TripPhotos } from '../../lib/trips';
import { stopDays, type TrailerStop } from './film';
import type { Trailer } from './trailer-player';

type Planned = {
  readonly name: string;
  readonly day: number | null;
  readonly destinationId?: string | null;
  /** On a public link, the stop is only a name. */
  readonly stop?: string | null;
};

/** Which stop a planned place belongs to: the one it names, else the one its day is spent at. */
function stopOf(stops: readonly TrailerStop[], place: Planned): number {
  const named = stops.filter(
    (stop) => stop.id === place.destinationId || (place.stop != null && stop.name === place.stop),
  );
  if (named.length === 1) return stops.indexOf(named[0]!);
  const day = place.day;
  if (day === null) return -1;
  const days = stopDays(stops);
  const at = days.findIndex(({ from, to }) => day >= from && day < to);
  return at === -1 && day === days.at(-1)?.to ? stops.length - 1 : at;
}

/** Puts each place on its stop, in the order of the days, naming a place once. */
function withPlaces(stops: readonly TrailerStop[], places: readonly Planned[]): TrailerStop[] {
  const lists = stops.map(() => new Set<string>());
  for (const place of places) lists[stopOf(stops, place)]?.add(place.name);
  return stops.map((stop, index) => ({ ...stop, places: [...lists[index]!] }));
}

/** The trailer of the person's own trip: exact dates, and what is planned or marked on the map at each stop. */
export function trailerOfTrip(
  trip: { readonly title: string; readonly startDate: string | null },
  destinations: readonly DestinationView[],
  places: readonly Planned[],
  spots: readonly { readonly stopId: string; readonly name: string }[],
  budget: BudgetData | null,
): Trailer {
  const stops = destinations.map((stop) => ({
    id: stop.id,
    name: stop.name,
    countryCode: stop.countryCode ?? null,
    latitude: stop.latitude,
    longitude: stop.longitude,
    nights: stop.nights,
    legMode: (stop.legMode ?? null) as LegMode | null,
    places: [],
  }));
  const planned = places
    .filter((place) => place.day !== null)
    .map((place, index) => ({ place, index }))
    .sort((a, b) => a.place.day! - b.place.day! || a.index - b.index)
    .map(({ place }) => place);
  return {
    title: trip.title,
    startDate: trip.startDate,
    answer: budget
      ? { status: budget.savings.status, readyMonth: budget.savings.readyMonth }
      : null,
    stops: withPlaces(stops, [
      ...planned,
      ...spots.map((spot) => ({ name: spot.name, day: null, destinationId: spot.stopId })),
    ]),
  };
}

/** The trailer of a public link: only what the link shows (the month, never the day; places only if shared). */
export function trailerOfSharedTrip(trip: SharedTrip): Trailer {
  const stops = trip.stops.map((stop, index) => ({ ...stop, id: String(index), places: [] }));
  return {
    title: trip.title,
    startMonth: trip.startMonth,
    stops: withPlaces(
      stops,
      (trip.days ?? []).flatMap(({ day, places }) =>
        places.map((place) => ({ name: place.name, day, stop: place.stop })),
      ),
    ),
  };
}

/** Each stop's photo in the route's order, from the photos the trip's page already asked for. */
export function photosInOrder(
  photos: TripPhotos | null,
  destinations: readonly { readonly id: string }[],
): (PlacePhoto | null)[] {
  return destinations.map(
    ({ id }) => photos?.stops.find((stop) => stop.stopId === id)?.photo ?? null,
  );
}
