import { describe, expect, it } from 'vitest';
import { homeCity } from '../geo/home-cities';
import { toCurrencyCode } from '../money/currency';
import { fromDecimal, money } from '../money/money';
import { addMonths, toLocalDate, yearMonthOf } from '../time';
import { SUGGESTED_DESTINATIONS } from './catalog';
import { COSTED_COUNTRIES } from './country-costs';
import { estimatePlan } from './estimate';
import { GATEWAYS, NEVER_SUGGESTED } from './gateways';
import { suggestPlan } from './plan';
import { reachByCountry, whereCanIGo, type ReachInput } from './reach';

const BRL = toCurrencyCode('BRL');
const reais = (amount: string) => fromDecimal(amount, BRL);
const today = toLocalDate('2026-12-21');
const inAYear = addMonths(yearMonthOf(today), 12);

const ask = (changes: Partial<ReachInput> = {}) =>
  whereCanIGo({
    origin: homeCity('fortaleza')!,
    days: 7,
    saved: reais('0'),
    monthly: reais('500'),
    by: inAYear,
    today,
    ...changes,
  });
const placeOf = (places: ReturnType<typeof ask>, id: string) =>
  places.find((place) => place.id === id);

describe('where can I go', () => {
  it('has a main city for every country with costs, unless it is suggested or left out on purpose', () => {
    const suggested = new Set(
      SUGGESTED_DESTINATIONS.flatMap(({ stops }) => stops.map((stop) => stop.countryCode)),
    );
    for (const code of COSTED_COUNTRIES) {
      expect(
        code in GATEWAYS || suggested.has(code) || NEVER_SUGGESTED.has(code),
        `${code} has costs but no main city`,
      ).toBe(true);
    }
    for (const code of Object.keys(GATEWAYS)) expect(COSTED_COUNTRIES).toContain(code);
  });

  it('never suggests a country left out for safety, however cheap', () => {
    const map = reachByCountry(ask({ saved: reais('900000') }));
    for (const code of NEVER_SUGGESTED) expect(map.has(code), code).toBe(false);
  });

  it('gives a suggested destination the same total as the planner', () => {
    const plan = suggestPlan({ destination: 'japan', likes: [], days: 7, comfort: 'budget' })!;
    expect(placeOf(ask(), 'japan')!.estimate).toEqual(
      estimatePlan(plan, homeCity('fortaleza')!, BRL),
    );
  });

  it('answers the month the money is ready, and whether it is in time', () => {
    for (const place of ask()) {
      const cost = place.estimate.middle.amountMinor;
      const months = Number((cost + 49_999n) / 50_000n);
      expect(place.monthsNeeded).toBe(months);
      expect(place.readyMonth).toBe(addMonths(yearMonthOf(today), months));
      expect(place.reach).toBe(
        months <= 12
          ? 'in-time'
          : months <= 18
            ? 'within-6-months'
            : months <= 24
              ? 'within-a-year'
              : 'later',
      );
    }
  });

  it('puts the cheapest first, and saving more or waiting longer never takes a place away', () => {
    const inTime = (places: ReturnType<typeof ask>) =>
      places.filter((place) => place.reach === 'in-time').map((place) => place.id);
    const places = ask();
    const costs = places.map((place) => place.estimate.middle.amountMinor);
    expect(costs).toEqual([...costs].sort((a, b) => Number(a - b)));
    expect(inTime(places).length).toBeGreaterThan(0);
    for (const better of [
      ask({ monthly: reais('900') }),
      ask({ saved: reais('3000') }),
      ask({ by: addMonths(inAYear, 6) }),
    ]) {
      expect(inTime(better)).toEqual(expect.arrayContaining(inTime(places)));
      expect(inTime(better).length).toBeGreaterThan(inTime(places).length);
    }
  });

  it('is ready now with the money already saved, and never without saving anything', () => {
    const rich = placeOf(ask({ saved: reais('900000'), monthly: reais('0') }), 'japan')!;
    expect(rich).toMatchObject({ monthsNeeded: 0, readyMonth: '2026-12', reach: 'in-time' });
    const none = placeOf(ask({ monthly: reais('0') }), 'japan')!;
    expect(none).toMatchObject({ monthsNeeded: null, readyMonth: null, reach: 'later' });
  });

  it('leaves home out: the person’s own city, and their country when it has no destination', () => {
    const fromRio = ask({ origin: homeCity('rio-de-janeiro')! });
    expect(placeOf(fromRio, 'rio-de-janeiro')).toBeUndefined();
    expect(placeOf(fromRio, 'sao-paulo')).toBeDefined();
    const usd = { saved: money(0n, 'USD'), monthly: money(20_000n, 'USD') };
    const fromLondon = reachByCountry(ask({ origin: homeCity('london')!, ...usd }));
    expect(fromLondon.has('GB')).toBe(false);
    expect(fromLondon.has('FR')).toBe(true);
  });

  it('gives a country the cheapest place in it', () => {
    const places = ask();
    const brazil = reachByCountry(places).get('BR')!;
    expect(brazil).toBe(places.find((place) => place.countries.includes('BR')));
  });
});
