import { describe, expect, it } from 'vitest';
import { toCurrencyCode } from '../money/currency';
import { sum } from '../money/money';
import { homeCity, HOME_CITIES } from '../geo/home-cities';
import { costLevelOf } from './country-costs';
import {
  adviseTrip,
  estimateTrip,
  firstSights,
  planTotal,
  researchedStop,
  type EstimateInput,
} from './estimate';
import { suggestPlan } from './plan';

const BRL = toCurrencyCode('BRL');
const FORTALEZA = { latitude: -3.7319, longitude: -38.5267, countryCode: 'BR' };
const SAO_PAULO = { latitude: -23.5505, longitude: -46.6333, countryCode: 'BR' };
const CURITIBA = { latitude: -25.4284, longitude: -49.2733, countryCode: 'BR' };
const LISBON = { latitude: 38.7223, longitude: -9.1393, countryCode: 'PT' };

const trip = (changes: Partial<EstimateInput> = {}) =>
  estimateTrip({
    origin: FORTALEZA,
    destination: SAO_PAULO,
    days: 4,
    stay: 'hostel',
    transport: 'public',
    currency: BRL,
    ...changes,
  });
const major = (amount: { amountMinor: bigint }) => Number(amount.amountMinor) / 100;
const lineOf = (estimate: ReturnType<typeof trip>, kind: string) =>
  estimate!.lines.find((line) => line.kind === kind);

describe('the whole trip estimate', () => {
  it('answers the first traveller: Fortaleza to São Paulo, four days, close to the sum made by hand (R$2,600)', () => {
    const estimate = trip()!;
    expect(estimate.precision).toBe('city');
    expect(estimate.withoutTravel).toBe(false);
    expect(estimate.lines.map((line) => line.kind)).toEqual([
      'flight',
      'stay',
      'food',
      'transport',
      'sights',
      'buffer',
    ]);
    expect(major(estimate.middle)).toBeGreaterThan(2300);
    expect(major(estimate.middle)).toBeLessThan(3000);
    // The listings found for this route (about R$920 to R$1,600) fall inside the flight's range.
    const flight = lineOf(estimate, 'flight')!;
    expect(major(flight.low)).toBeLessThanOrEqual(920);
    expect(major(flight.high)).toBeGreaterThanOrEqual(1600);
  });

  it('adds up: each total is the sum of its lines, low to high', () => {
    for (const destination of [SAO_PAULO, CURITIBA, LISBON]) {
      const estimate = trip({ destination, days: 9, stay: 'hotel', transport: 'rides' })!;
      for (const end of ['low', 'middle', 'high'] as const)
        expect(estimate[end]).toEqual(
          sum(
            estimate.lines.map((line) => line[end]),
            BRL,
          ),
        );
      for (const line of estimate.lines) {
        expect(line.low.amountMinor).toBeLessThanOrEqual(line.middle.amountMinor);
        expect(line.middle.amountMinor).toBeLessThanOrEqual(line.high.amountMinor);
      }
    }
  });

  it('costs more in a hotel than in an apartment, and in an apartment than in a hostel', () => {
    for (const destination of [SAO_PAULO, CURITIBA, LISBON]) {
      const [hostel, apartment, hotel] = (['hostel', 'apartment', 'hotel'] as const).map((stay) =>
        major(trip({ destination, stay })!.middle),
      );
      expect(hostel).toBeLessThan(apartment!);
      expect(apartment).toBeLessThan(hotel!);
    }
  });

  it('costs more by ride apps than by public transport, and more by car', () => {
    const [transit, rides, car] = (['public', 'rides', 'car'] as const).map((transport) =>
      major(trip({ transport })!.middle),
    );
    expect(transit).toBeLessThan(rides!);
    expect(rides).toBeLessThan(car!);
  });

  it('uses the country level for a city nobody researched, and says so', () => {
    expect(researchedStop(CURITIBA)).toBeNull();
    expect(researchedStop(SAO_PAULO)?.key).toBe('sao-paulo');
    const estimate = trip({ destination: CURITIBA })!;
    expect(estimate.precision).toBe('country');
    expect(estimate.lines).toHaveLength(6);
  });

  it('leaves the way there out, and says so, when nobody knows where the person leaves from', () => {
    const estimate = trip({ origin: null })!;
    expect(estimate.withoutTravel).toBe(true);
    expect(lineOf(estimate, 'flight')).toBeUndefined();
    const typed = { latitude: null, longitude: null, countryCode: 'BR' };
    expect(trip({ destination: typed })!.withoutTravel).toBe(true);
  });

  it('goes by road when it is near, and has no way there within the same city', () => {
    const campinas = { latitude: -22.9056, longitude: -47.0608, countryCode: 'BR' };
    const near = trip({ origin: campinas })!;
    expect(lineOf(near, 'bus')).toBeDefined();
    expect(lineOf(near, 'flight')).toBeUndefined();
    const home = trip({ origin: SAO_PAULO })!;
    expect(home.withoutTravel).toBe(false);
    expect(home.lines[0]!.kind).toBe('stay');
  });

  it('flies abroad at the international ranges', () => {
    const domestic = lineOf(trip(), 'flight')!;
    const abroad = lineOf(trip({ destination: LISBON }), 'flight')!;
    expect(major(abroad.middle)).toBeGreaterThan(major(domestic.middle) * 2);
  });

  it('does not let one expensive experience raise every day', () => {
    const buenosAires = { latitude: -34.6037, longitude: -58.3816, countryCode: 'AR' };
    const estimate = trip({ destination: buenosAires })!;
    expect(estimate.precision).toBe('city');
    expect(major(lineOf(estimate, 'sights')!.middle)).toBeLessThan(900);
  });

  it('has no stay for a day trip, and keeps odd lengths within what it estimates', () => {
    expect(lineOf(trip({ days: 1 }), 'stay')).toBeUndefined();
    expect(trip({ days: 0 })).toEqual(trip({ days: 1 }));
    expect(trip({ days: 400 })).toEqual(trip({ days: 90 }));
  });

  it('answers null without figures: an unknown country, or a currency with no recorded rate', () => {
    expect(trip({ destination: { latitude: 0, longitude: 0, countryCode: 'ZZ' } })).toBeNull();
    expect(
      trip({ destination: { latitude: null, longitude: null, countryCode: null } }),
    ).toBeNull();
    expect(trip({ currency: toCurrencyCode('ARS') })).toBeNull();
    expect(trip({ currency: toCurrencyCode('USD') })!.middle.currency).toBe('USD');
  });

  it('works in a currency without cents', () => {
    const yen = trip({ currency: toCurrencyCode('JPY') })!;
    expect(yen.middle.currency).toBe('JPY');
    expect(yen.middle.amountMinor).toBeGreaterThan(50_000n);
    expect(yen.middle.amountMinor).toBeLessThan(120_000n);
  });
});

describe('the sights of a first visit', () => {
  it('starts with the best known, about two a day, and has none outside the researched cities', () => {
    const weekend = firstSights(SAO_PAULO, 2);
    expect(weekend).toHaveLength(4);
    expect(weekend.every((sight) => !sight.offbeat)).toBe(true);
    expect(firstSights(SAO_PAULO, 30)).toHaveLength(10);
    expect(firstSights(CURITIBA, 5)).toEqual([]);
  });
});

describe('a suggested plan with the way there', () => {
  const plan = suggestPlan({ destination: 'sao-paulo', likes: [], days: 4, comfort: 'budget' })!;

  it('adds the flight from where the person leaves', () => {
    const total = planTotal(plan, homeCity('fortaleza'));
    expect(total.travel?.kind).toBe('flight');
    expect(total.middle).toEqual(
      sum([plan.estimate.middle, total.travel!.middle], toCurrencyCode('USD')),
    );
  });

  it('is the plan itself without a place to leave from, or leaving from the same city', () => {
    for (const origin of [null, homeCity('sao-paulo'), homeCity('nowhere')])
      expect(planTotal(plan, origin)).toEqual({ ...plan.estimate, travel: null });
  });

  it('knows how to price the way from every city it offers', () => {
    expect(new Set(HOME_CITIES.map((city) => city.id)).size).toBe(HOME_CITIES.length);
    for (const city of HOME_CITIES.filter(({ id }) => id !== 'sao-paulo'))
      expect(planTotal(plan, city).travel, city.id).not.toBeNull();
  });
});

describe('country cost levels', () => {
  it('reads a country in any case, and knows no country twice', () => {
    expect(costLevelOf('br')).toBe(2);
    expect(costLevelOf('CH')).toBe(5);
    expect(costLevelOf(null)).toBeNull();
    expect(costLevelOf('ZZ')).toBeNull();
  });
});

describe('the advice for someone who does not know', () => {
  it('is a hostel and public transport for a short trip, an apartment for a long one', () => {
    expect(adviseTrip({ days: 4 })).toMatchObject({ stay: 'hostel', transport: 'public' });
    expect(adviseTrip({ days: 10 })).toMatchObject({
      stay: 'apartment',
      stayReason: 'long-stay',
    });
  });
});
