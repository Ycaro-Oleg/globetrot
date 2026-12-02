import { DEFAULT_SPOT_KIND } from './destinations';
import { tripDays } from './days';
import { shortestSpotOrder, type RoutableSpot } from './spot-route';

/** A typical visit for each kind of map spot, when it goes on a day (sights take longer). */
export const spotMinutes = (kind: string): number => (kind === 'sight' ? 120 : 60);

/** Where the person sleeps and how they arrive are not visits. */
const isVisit = (spot: RoutableSpot) => spot.kind !== 'stay' && spot.kind !== 'transport';

/** Four sights are eight hours: more would make a "full day". */
export const SPREAD_SPOTS_PER_DAY = 4;

interface SpreadSpot extends RoutableSpot {
  readonly name: string;
}

export interface SpreadPlace {
  readonly stopId: string;
  readonly name: string;
  readonly minutes: number;
  readonly day: number | null;
}

/**
 * The spots on the map, laid out on the trip's days as a first plan: each stop's spots on the days spent there,
 * the ones close to each other on the same day, at most four a day. The departure day stays free, and so does the
 * last day before it (a trip of one night has only one day to use). What does not fit has no day. Where the person
 * sleeps and arrives is not a visit.
 */
export function spreadSpots(
  stops: readonly {
    readonly id: string;
    readonly nights: number;
    readonly spots: readonly SpreadSpot[];
  }[],
): SpreadPlace[] {
  const full = tripDays({
    startDate: null,
    stops: stops.map(({ id, nights }) => ({ id, nights, state: 'planned', places: [] })),
  }).filter((day) => !day.departure);
  const usable = full.length > 1 ? full.slice(0, -1) : full;
  return stops.flatMap((stop) => {
    const days = usable.filter((day) => day.stopId === stop.id).map((day) => day.index);
    const visits = shortestSpotOrder(stop.spots.filter(isVisit));
    // Evenly over the days there are, or four a day until the days run out.
    const fits = visits.length <= days.length * SPREAD_SPOTS_PER_DAY;
    const perDay = fits
      ? Math.max(1, visits.length / Math.max(1, days.length))
      : SPREAD_SPOTS_PER_DAY;
    return visits.map((spot, index) => ({
      stopId: stop.id,
      name: spot.name,
      minutes: spotMinutes(spot.kind ?? DEFAULT_SPOT_KIND),
      day: days[Math.floor(index / perDay)] ?? null,
    }));
  });
}
