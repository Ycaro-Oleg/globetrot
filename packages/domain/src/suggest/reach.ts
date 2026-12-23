import { distanceKm } from '../geo/distance';
import type { CurrencyCode } from '../money/currency';
import { money, subtract, type Money } from '../money/money';
import { addMonths, yearMonthOf, type LocalDate, type YearMonth } from '../time';
import { monthsToSave } from '../trip/savings';
import { SUGGESTED_DESTINATIONS, type SuggestedDestination } from './catalog';
import { COSTED_COUNTRIES } from './country-costs';
import { estimatePlan, estimateTrip, type EstimatePlace, type TripEstimate } from './estimate';
import { GATEWAYS, NEVER_SUGGESTED } from './gateways';
import { suggestPlan } from './plan';

/**
 * "Where can I go?": every place Globetrot can estimate, with the month the money for it is ready (business rules:
 * Where can I go). One person, a hostel and public transport, the way there included. Pure: `today` is injected.
 */

/** In time for the month asked; up to six months or a year after it; or later (or never, saving nothing). */
export const REACHES = ['in-time', 'within-6-months', 'within-a-year', 'later'] as const;
export type Reach = (typeof REACHES)[number];

export interface ReachInput {
  readonly origin: EstimatePlace & { readonly latitude: number; readonly longitude: number };
  readonly days: number;
  readonly saved: Money;
  readonly monthly: Money;
  /** The month the person would like to go. */
  readonly by: YearMonth;
  readonly today: LocalDate;
}

export interface ReachPlace {
  /** The suggested destination's id, or the country's code. */
  readonly id: string;
  /** The suggested destination this is, or null for a country known only by its cost level. */
  readonly destination: SuggestedDestination | null;
  /** The countries the trip visits. */
  readonly countries: readonly string[];
  readonly estimate: TripEstimate;
  /** Null when nothing is set aside each month and the savings do not cover it. */
  readonly monthsNeeded: number | null;
  readonly readyMonth: YearMonth | null;
  readonly reach: Reach;
}

/** Nearer than this is home, not a trip. */
const HOME_KM = 30;

function reachOf(ready: YearMonth | null, by: YearMonth): Reach {
  if (ready === null) return 'later';
  if (ready <= by) return 'in-time';
  if (ready <= addMonths(by, 6)) return 'within-6-months';
  return ready <= addMonths(by, 12) ? 'within-a-year' : 'later';
}

/** Every place, the cheapest first. `saved` and `monthly` share one currency; empty when it has no recorded rate. */
export function whereCanIGo(input: ReachInput): readonly ReachPlace[] {
  const { origin, days, saved, monthly, by, today } = input;
  const currency: CurrencyCode = saved.currency;
  const places: ReachPlace[] = [];
  const add = (
    id: string,
    destination: SuggestedDestination | null,
    countries: readonly string[],
    estimate: TripEstimate | null,
  ) => {
    if (!estimate) return;
    const missing = subtract(estimate.middle, saved);
    const left = missing.amountMinor > 0n ? missing : money(0n, currency);
    const monthsNeeded = monthsToSave(left, monthly);
    const readyMonth = monthsNeeded === null ? null : addMonths(yearMonthOf(today), monthsNeeded);
    const reach = reachOf(readyMonth, by);
    places.push({ id, destination, countries, estimate, monthsNeeded, readyMonth, reach });
  };

  // The suggested destinations, by the very sum their own pages and the landing's planner show.
  for (const destination of SUGGESTED_DESTINATIONS) {
    const plan = suggestPlan({ destination: destination.id, likes: [], days, comfort: 'budget' })!;
    if (distanceKm(origin, plan.stops[0]!.stop) <= HOME_KM) continue;
    const countries = [...new Set(plan.stops.map(({ stop }) => stop.countryCode))];
    add(destination.id, destination, countries, estimatePlan(plan, origin, currency));
  }

  // Every other country, by its cost level, measured to its main city.
  const visited = new Set(places.flatMap((place) => place.countries));
  for (const countryCode of COSTED_COUNTRIES) {
    const gateway = GATEWAYS[countryCode];
    if (!gateway || visited.has(countryCode) || NEVER_SUGGESTED.has(countryCode)) continue;
    // Home: a trip inside it needs a destination of its own, not the country's main city.
    if (countryCode === origin.countryCode) continue;
    const [latitude, longitude] = gateway;
    const destination = { latitude, longitude, countryCode };
    if (distanceKm(origin, destination) <= HOME_KM) continue;
    const estimate = estimateTrip({
      origin,
      destination,
      days,
      stay: 'hostel',
      transport: 'public',
      currency,
    });
    add(countryCode, null, [countryCode], estimate);
  }

  return places.sort((a, b) =>
    Number(a.estimate.middle.amountMinor - b.estimate.middle.amountMinor),
  );
}

/** Each country's best answer: the cheapest place in it (`places` as `whereCanIGo` orders them). */
export function reachByCountry(places: readonly ReachPlace[]): ReadonlyMap<string, ReachPlace> {
  const best = new Map<string, ReachPlace>();
  for (const place of places) {
    for (const country of place.countries) if (!best.has(country)) best.set(country, place);
  }
  return best;
}
