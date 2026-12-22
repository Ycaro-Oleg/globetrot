import { continentOf } from '../geo/continents';
import { distanceKm, type LatLng } from '../geo/distance';
import { minorUnitExponent, type CurrencyCode } from '../money/currency';
import { convert } from '../money/exchange-rate';
import { money, sum, type Money } from '../money/money';
import {
  SUGGESTED_DESTINATIONS,
  type SuggestedExperience,
  type SuggestedStop,
  type UsdRange,
} from './catalog';
import { costLevelOf, typicalsOfLevel, type DailyTypicals } from './country-costs';
import type { ExpenseCategory } from '../trip/types';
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
/** The biggest group estimated. */
export const ESTIMATE_MAX_PEOPLE = 6;
/** A room or an apartment sleeps two, a car or a ride takes four: what a group shares. */
const PEOPLE_PER_ROOM = 2;
const PEOPLE_PER_CAR = 4;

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
  /** How many people the total is for; one when left out. */
  readonly people?: number;
  readonly stay: StayKind;
  readonly transport: CityTransport;
  readonly currency: CurrencyCode;
}

/** The budget's category of each line. */
export const ESTIMATE_LINE_CATEGORY = {
  flight: 'flights',
  bus: 'intercity_transport',
  stay: 'stay',
  food: 'food',
  transport: 'local_transport',
  sights: 'experiences',
  buffer: 'buffer',
} as const satisfies Record<EstimateLineKind, ExpenseCategory>;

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

/** A day's sights in a researched city: the median, so one skydive does not make every day expensive. */
function usualSightsOf(stop: SuggestedStop): UsdRange {
  const usual = (end: 0 | 1) => {
    const costs = stop.experiences.map((experience) => experience.cost[end]).sort((a, b) => a - b);
    const half = costs.length / 2;
    return (costs[Math.ceil(half) - 1]! + costs[Math.floor(half)]!) / 2;
  };
  return [usual(0), usual(1)];
}

/** A researched city's own figures; the kinds it has no research for come from its country's level. */
function typicalsOfStop(stop: SuggestedStop, country: DailyTypicals): DailyTypicals {
  const { budget, comfort } = stop.daily;
  return {
    ...country,
    hostel: budget.stay,
    hotel: comfort.stay,
    // No listing of its own: between a bed in a hostel and a hotel room.
    apartment: halfway(budget.stay, comfort.stay),
    foodBudget: budget.food,
    foodComfort: comfort.food,
    publicTransport: budget.local,
    sights: usualSightsOf(stop),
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
 * The typical cost of the whole trip for everyone going, in `currency` at the recorded reference rate. Null when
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
  const people = Math.min(ESTIMATE_MAX_PEOPLE, Math.max(1, Math.round(input.people ?? 1)));
  const beds = stay === 'hostel' ? people : Math.ceil(people / PEOPLE_PER_ROOM);
  const fares = transport === 'public' ? people : Math.ceil(people / PEOPLE_PER_CAR);
  const way = wayThere(origin, destination);
  return addUp(
    [
      way && { ...way, cost: times(way.cost, people) },
      { kind: 'stay', cost: times(daily[stay], (days - 1) * beds) },
      // A hotel room has no kitchen; a hostel or an apartment does.
      {
        kind: 'food',
        cost: times(stay === 'hotel' ? daily.foodComfort : daily.foodBudget, days * people),
      },
      {
        kind: 'transport',
        cost: times(
          transport === 'public' ? daily.publicTransport : daily[transport],
          days * fares,
        ),
      },
      { kind: 'sights', cost: times(daily.sights, days * people) },
    ],
    currency,
    {
      precision: stop ? 'city' : 'country',
      withoutTravel: !pointOf(origin) || !pointOf(destination),
    },
  );
}

interface Cost {
  readonly kind: EstimateLineKind;
  /** The whole trip's, in US dollars. */
  readonly cost: UsdRange;
}

const times = ([low, high]: UsdRange, count: number): UsdRange => [low * count, high * count];
const plus = (a: UsdRange, b: UsdRange): UsdRange => [a[0] + b[0], a[1] + b[1]];

/** Where most flights between the Americas and Africa connect. */
const LISBON: LatLng = { latitude: 38.7223, longitude: -9.1393 };
/** The African countries with flights of their own from South America. */
const AFRICA_DIRECT = new Set(['AO', 'ZA']);

/**
 * How far a flight goes. The straight line, except between the Americas and Africa: hardly any flight crosses there,
 * so Accra, close to Fortaleza on the map, is priced through Europe, as people fly it.
 */
function flownKm(from: LatLng, to: LatLng, countries: readonly (string | null | undefined)[]) {
  const continents = countries.map((code) => (code ? continentOf(code) : null));
  const crosses =
    continents.includes('africa') && continents.some((continent) => continent?.endsWith('america'));
  return crosses && !countries.some((code) => code && AFRICA_DIRECT.has(code))
    ? distanceKm(from, LISBON) + distanceKm(LISBON, to)
    : distanceKm(from, to);
}

/** The round trip by its distance: a bus when it is near, a flight otherwise, nothing within the same city. */
function wayThere(origin: EstimatePlace | null, destination: EstimatePlace): Cost | null {
  const from = pointOf(origin);
  const to = pointOf(destination);
  if (!from || !to) return null;
  const km = distanceKm(from, to);
  if (km <= SAME_CITY_KM) return null;
  if (km <= BUS_MAX_KM) return { kind: 'bus', cost: inBand(BUS, km) };
  const withinBrazil = origin?.countryCode === 'BR' && destination.countryCode === 'BR';
  const flown = flownKm(from, to, [origin?.countryCode, destination.countryCode]);
  return { kind: 'flight', cost: inBand(withinBrazil ? BRAZIL_FLIGHTS : FLIGHTS, flown) };
}

/** Each cost as a line in `currency`, a tenth for surprises, and the sums. */
function addUp(
  costs: readonly (Cost | null)[],
  currency: CurrencyCode,
  about: Pick<TripEstimate, 'precision' | 'withoutTravel'>,
): TripEstimate {
  const rate = suggestReferenceRate(currency);
  const inCurrency = (usd: number) => {
    const amount = money(BigInt(Math.round(usd * 100)), 'USD');
    return rounded(rate ? convert(amount, rate).converted : amount);
  };
  const lines: EstimateLine[] = costs
    .filter((cost) => cost !== null)
    .filter(({ kind, cost }) => kind !== 'stay' || cost[1] > 0)
    .map(({ kind, cost: [low, high] }) => ({
      kind,
      low: inCurrency(low),
      high: inCurrency(high),
      middle: inCurrency((low + high) / 2),
    }));
  const totalOf = (end: 'low' | 'high' | 'middle') =>
    sum(
      lines.map((line) => line[end]),
      currency,
    );
  const tenth = (amount: Money) => rounded(money(amount.amountMinor / 10n, currency));
  lines.push({
    kind: 'buffer',
    low: tenth(totalOf('low')),
    high: tenth(totalOf('high')),
    middle: tenth(totalOf('middle')),
  });
  return { lines, low: totalOf('low'), high: totalOf('high'), middle: totalOf('middle'), ...about };
}

/**
 * A suggested plan's whole cost for one person, with the same figures and the same sum as `estimateTrip`, so one trip
 * never has two totals: "budget" is a hostel and public transport, "comfort" a hotel and ride apps. The way there is
 * measured to the first stop and left out without `origin`. Sights are the typical day's, or the plan's own when
 * those cost more. Null when the currency has no recorded rate.
 */
export function estimatePlan(
  plan: Pick<SuggestedPlan, 'stops' | 'comfort'>,
  origin: EstimatePlace | null,
  currency: CurrencyCode,
): TripEstimate | null {
  const first = plan.stops[0]?.stop;
  if (!first || (!suggestReferenceRate(currency) && currency !== 'USD')) return null;
  const none: UsdRange = [0, 0];
  let [stay, food, transport, usualSights, plannedSights] = [none, none, none, none, none];
  plan.stops.forEach(({ stop, nights, experiences, next }, index) => {
    // The day of the way home belongs to the last stop.
    const days = nights + (index === plan.stops.length - 1 ? 1 : 0);
    const daily = stop.daily[plan.comfort];
    stay = plus(stay, times(daily.stay, nights));
    food = plus(food, times(daily.food, days));
    transport = plus(transport, plus(times(daily.local, days), next?.cost ?? none));
    usualSights = plus(usualSights, times(usualSightsOf(stop), days));
    plannedSights = experiences.reduce((total, { cost }) => plus(total, cost), plannedSights);
  });
  const middle = ([low, high]: UsdRange) => (low + high) / 2;
  return addUp(
    [
      wayThere(origin, first),
      { kind: 'stay', cost: stay },
      { kind: 'food', cost: food },
      { kind: 'transport', cost: transport },
      {
        kind: 'sights',
        cost: middle(plannedSights) > middle(usualSights) ? plannedSights : usualSights,
      },
    ],
    currency,
    { precision: 'city', withoutTravel: !pointOf(origin) },
  );
}

/** From this many days on, an apartment's kitchen and weekly price start to pay off. */
const LONG_STAY_DAYS = 7;

export interface TripAdvice {
  readonly stay: StayKind;
  readonly stayReason: 'cheapest-alone' | 'long-stay' | 'shared';
  readonly transport: CityTransport;
  readonly transportReason: 'city-transit';
}

/** What to start from for someone who does not know: a choice with its reason, never a rule. */
export function adviseTrip({
  days,
  people = 1,
}: {
  readonly days: number;
  readonly people?: number;
}): TripAdvice {
  const long = days >= LONG_STAY_DAYS;
  const shared = people > 1;
  return {
    stay: long || shared ? 'apartment' : 'hostel',
    stayReason: shared ? 'shared' : long ? 'long-stay' : 'cheapest-alone',
    transport: 'public',
    transportReason: 'city-transit',
  };
}
