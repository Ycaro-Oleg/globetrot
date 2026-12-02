import { distanceKm, type LatLng } from '../geo/distance';
import { minorUnitExponent, type CurrencyCode } from '../money/currency';
import { convert } from '../money/exchange-rate';
import { add, money, sum, type Money } from '../money/money';
import {
  SUGGESTED_DESTINATIONS,
  type SuggestedExperience,
  type SuggestedStop,
  type UsdRange,
} from './catalog';
import { costLevelOf, typicalsOfLevel, type DailyTypicals } from './country-costs';
import type { SuggestedPlan } from './plan';
import { suggestReferenceRate } from './rates';

/**
 * What a whole trip typically costs one person (ADR-0043): the way there and back, the stay, food, getting around,
 * sights and a buffer. Every figure is a typical range with a research date, never a quote.
 */

/** The day the flight, stay, transport and country figures here were researched. */
export const ESTIMATE_RESEARCHED_ON = '2026-12-02';

export const STAY_KINDS = ['hostel', 'apartment', 'hotel'] as const;
export type StayKind = (typeof STAY_KINDS)[number];

export const CITY_TRANSPORTS = ['public', 'rides', 'car'] as const;
export type CityTransport = (typeof CITY_TRANSPORTS)[number];

export const ESTIMATE_LINES = [
  'flight',
  'bus',
  'stay',
  'food',
  'transport',
  'sights',
  'buffer',
] as const;
export type EstimateLineKind = (typeof ESTIMATE_LINES)[number];

/** The longest trip estimated, in days. */
export const ESTIMATE_MAX_DAYS = 90;

export interface EstimatePlace {
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly countryCode: string | null;
}

export interface EstimateInput {
  /** Where the person leaves from, or null when they have not said: then the way there is left out. */
  readonly origin: EstimatePlace | null;
  readonly destination: EstimatePlace;
  readonly days: number;
  readonly stay: StayKind;
  readonly transport: CityTransport;
  readonly currency: CurrencyCode;
}

export interface EstimateLine {
  readonly kind: EstimateLineKind;
  readonly low: Money;
  readonly high: Money;
  readonly middle: Money;
}

export interface TripEstimate {
  readonly lines: readonly EstimateLine[];
  /** Sums of the lines, so what the person sees always adds up. */
  readonly low: Money;
  readonly high: Money;
  readonly middle: Money;
  /** `city`: researched for this city. `country`: by the country's cost level, less precise. */
  readonly precision: 'city' | 'country';
  /** The way there and back is missing because one of the two places has no point on the map. */
  readonly withoutTravel: boolean;
}

/** A city this close to a researched stop, in the same country, uses the stop's figures. */
const SAME_CITY_KM = 30;
/** Up to here the way there is by road: a flight is rarely worth it. */
const BUS_MAX_KM = 400;

type Band = readonly [upToKm: number, range: UsdRange];

/** Round trip within Brazil, boarding fees included (ANAC's average fare, checked against one route's listings). */
const BRAZIL_FLIGHTS: readonly Band[] = [
  [700, [87, 208]],
  [1500, [121, 278]],
  [3000, [156, 330]],
  [Infinity, [208, 451]],
];
/** Round trip anywhere else. */
const FLIGHTS: readonly Band[] = [
  [1500, [90, 400]],
  [4500, [220, 600]],
  [6500, [400, 900]],
  [9500, [500, 1150]],
  [Infinity, [800, 1800]],
];
const BUS: readonly Band[] = [
  [150, [8, 30]],
  [BUS_MAX_KM, [17, 60]],
];

const inBand = (bands: readonly Band[], km: number) => bands.find(([upTo]) => km <= upTo)![1];

const pointOf = (place: EstimatePlace | null): LatLng | null =>
  place && place.latitude !== null && place.longitude !== null
    ? { latitude: place.latitude, longitude: place.longitude }
    : null;

/** The researched stop a place is in, or null: the nearest one of its country within `SAME_CITY_KM`. */
export function researchedStop(place: EstimatePlace): SuggestedStop | null {
  const point = pointOf(place);
  if (!point) return null;
  let best: { stop: SuggestedStop; km: number } | null = null;
  for (const stop of SUGGESTED_DESTINATIONS.flatMap((destination) => destination.stops)) {
    if (place.countryCode !== null && stop.countryCode !== place.countryCode) continue;
    const km = distanceKm(point, stop);
    if (km <= SAME_CITY_KM && (!best || km < best.km)) best = { stop, km };
  }
  return best?.stop ?? null;
}

/** Up to this many sights, so a first map is not crowded. */
const FIRST_SIGHTS_MAX = 10;

/**
 * The sights to start a first visit with, in a researched city (none elsewhere): about two a day, the best known
 * first, then the ones few people talk about, in the order the city lists them.
 */
export function firstSights(place: EstimatePlace, days: number): readonly SuggestedExperience[] {
  const all = researchedStop(place)?.experiences ?? [];
  const chosen = [...all]
    .sort((a, b) => Number(a.offbeat) - Number(b.offbeat))
    .slice(0, Math.min(FIRST_SIGHTS_MAX, Math.max(1, Math.round(days)) * 2));
  return all.filter((experience) => chosen.includes(experience));
}

const halfway = (a: UsdRange, b: UsdRange): UsdRange => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** A researched city's own figures; the kinds it has no research for come from its country's level. */
function typicalsOfStop(stop: SuggestedStop, country: DailyTypicals): DailyTypicals {
  const { budget, comfort } = stop.daily;
  // The median, so one skydive does not make every day expensive.
  const usual = (end: 0 | 1) => {
    const costs = stop.experiences.map((experience) => experience.cost[end]).sort((a, b) => a - b);
    const half = costs.length / 2;
    return (costs[Math.ceil(half) - 1]! + costs[Math.floor(half)]!) / 2;
  };
  return {
    ...country,
    hostel: budget.stay,
    hotel: comfort.stay,
    // No listing of its own: between a bed in a hostel and a hotel room.
    apartment: halfway(budget.stay, comfort.stay),
    foodBudget: budget.food,
    foodComfort: comfort.food,
    publicTransport: budget.local,
    sights: [usual(0), usual(1)],
  };
}

/** Two significant digits, so an estimate never looks like a price. */
function rounded(amount: Money): Money {
  const unit = 10 ** minorUnitExponent(amount.currency);
  const major = Number(amount.amountMinor) / unit;
  const step = Math.max(1, 10 ** (Math.floor(Math.log10(Math.max(1, major))) - 1));
  return money(BigInt(Math.round(Math.round(major / step) * step * unit)), amount.currency);
}

/**
 * The typical cost of the whole trip for one person, in `currency` at the recorded reference rate. Null when
 * Globetrot has no figures for the destination's country or no rate for the currency: the person types their own.
 */
export function estimateTrip(input: EstimateInput): TripEstimate | null {
  const { origin, destination, stay, transport, currency } = input;
  const rate = suggestReferenceRate(currency);
  if (!rate && currency !== 'USD') return null;
  const stop = researchedStop(destination);
  const level = costLevelOf(destination.countryCode ?? stop?.countryCode);
  if (!level) return null;
  const country = typicalsOfLevel(level);
  const daily = stop ? typicalsOfStop(stop, country) : country;

  const days = Math.min(ESTIMATE_MAX_DAYS, Math.max(1, Math.round(input.days)));
  const nights = days - 1;
  const line = (kind: EstimateLineKind, [low, high]: UsdRange, times = 1): EstimateLine => {
    const inCurrency = (usd: number) => {
      const amount = money(BigInt(Math.round(usd * times * 100)), 'USD');
      return rounded(rate ? convert(amount, rate).converted : amount);
    };
    return {
      kind,
      low: inCurrency(low),
      high: inCurrency(high),
      middle: inCurrency((low + high) / 2),
    };
  };

  const from = pointOf(origin);
  const to = pointOf(destination);
  const km = from && to ? distanceKm(from, to) : null;
  const lines: EstimateLine[] = [];
  if (km !== null && km > SAME_CITY_KM) {
    if (km <= BUS_MAX_KM) lines.push(line('bus', inBand(BUS, km)));
    else {
      const withinBrazil = origin?.countryCode === 'BR' && destination.countryCode === 'BR';
      lines.push(line('flight', inBand(withinBrazil ? BRAZIL_FLIGHTS : FLIGHTS, km)));
    }
  }
  if (nights > 0) lines.push(line('stay', daily[stay], nights));
  lines.push(
    // A hotel room has no kitchen; a hostel or an apartment does.
    line('food', stay === 'hotel' ? daily.foodComfort : daily.foodBudget, days),
    line('transport', transport === 'public' ? daily.publicTransport : daily[transport], days),
    line('sights', daily.sights, days),
  );
  const tenth = (amounts: readonly Money[]) =>
    rounded(money(sum(amounts, currency).amountMinor / 10n, currency));
  lines.push({
    kind: 'buffer',
    low: tenth(lines.map(({ low }) => low)),
    high: tenth(lines.map(({ high }) => high)),
    middle: tenth(lines.map(({ middle }) => middle)),
  });

  return {
    lines,
    low: sum(
      lines.map(({ low }) => low),
      currency,
    ),
    high: sum(
      lines.map(({ high }) => high),
      currency,
    ),
    middle: sum(
      lines.map(({ middle }) => middle),
      currency,
    ),
    precision: stop ? 'city' : 'country',
    withoutTravel: km === null,
  };
}

export interface PlanTotal {
  readonly low: Money;
  readonly high: Money;
  readonly middle: Money;
  /** The way there and back included above, or null without a place to leave from. */
  readonly travel: EstimateLine | null;
}

/**
 * A suggested plan's typical cost with the way there and back, in US dollars like the plan itself, so every screen
 * converts the same amount. The way is measured to the plan's first stop.
 */
export function planTotal(plan: SuggestedPlan, origin: EstimatePlace | null): PlanTotal {
  const destination = plan.stops[0]?.stop;
  const travel =
    (origin &&
      destination &&
      estimateTrip({
        origin,
        destination,
        days: 1,
        stay: 'hostel',
        transport: 'public',
        currency: 'USD' as CurrencyCode,
      })?.lines.find((line) => line.kind === 'flight' || line.kind === 'bus')) ||
    null;
  const { low, high, middle } = plan.estimate;
  return travel
    ? {
        low: add(low, travel.low),
        high: add(high, travel.high),
        middle: add(middle, travel.middle),
        travel,
      }
    : { low, high, middle, travel: null };
}

/** From this many days on, an apartment's kitchen and weekly price start to pay off. */
const LONG_STAY_DAYS = 7;

export interface TripAdvice {
  readonly stay: StayKind;
  readonly stayReason: 'cheapest-alone' | 'long-stay';
  readonly transport: CityTransport;
  readonly transportReason: 'city-transit';
}

/** What to start from for someone who does not know: a choice with its reason, never a rule. */
export function adviseTrip({ days }: { readonly days: number }): TripAdvice {
  const long = days >= LONG_STAY_DAYS;
  return {
    stay: long ? 'apartment' : 'hostel',
    stayReason: long ? 'long-stay' : 'cheapest-alone',
    transport: 'public',
    transportReason: 'city-transit',
  };
}
