import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fromDecimal } from '../money';
import { toLocalDate } from '../time';
import { JAPAN_TODAY, japanDemo, japanReady } from './__fixtures__/japan-demo';
import {
  MILESTONES,
  earnedStamps,
  milestones,
  recordStamps,
  stopsWithoutBed,
  type MilestoneState,
} from './milestones';
import type { TripPlan } from './types';

const earned = (m: MilestoneState) => MILESTONES.filter((k) => m[k]);

describe('milestones', () => {
  it('gives the Japan demo 4 of 9 stamps, like the prototype', () => {
    expect(earned(milestones(japanDemo(), JAPAN_TODAY))).toEqual([
      'dest',
      'route',
      'budget',
      'saved',
    ]);
  });

  it('plans "every day" without a place on the departure day, but never for a route of day trips only', () => {
    const planned: TripPlan = {
      ...japanDemo(),
      stops: [{ id: 'a', nights: 1, state: 'planned', places: [{ id: 'p', day: 1, done: false }] }],
    };
    expect(milestones(planned, JAPAN_TODAY).itin).toBe(true);
    const dayTrip: TripPlan = {
      ...japanDemo(),
      stops: [{ id: 'sintra', nights: 0, state: 'planned', places: [] }],
    };
    expect(milestones(dayTrip, JAPAN_TODAY).itin).toBe(false);
  });

  it('earns all nine once every gap is closed', () => {
    expect(earned(milestones(japanReady(), JAPAN_TODAY))).toEqual([...MILESTONES]);
  });

  it('withholds "ready" while money is still missing', () => {
    const trip: TripPlan = {
      ...japanReady(),
      savings: { ...japanReady().savings, saved: fromDecimal('14279.99', 'BRL') },
    };
    const m = milestones(trip, JAPAN_TODAY);
    expect(m.check && m.docs && m.stays && m.itin).toBe(true);
    expect(m.ready).toBe(false);
  });

  describe('saved: at least 10% of the total (currency-neutral)', () => {
    const at = (saved: string) =>
      milestones(
        { ...japanDemo(), savings: { ...japanDemo().savings, saved: fromDecimal(saved, 'BRL') } },
        JAPAN_TODAY,
      ).saved;

    it('is earned at exactly 10%', () => expect(at('1370')).toBe(true));
    it('is not earned just below 10%', () => expect(at('1369.99')).toBe(false));
    it('is not earned with nothing saved', () => expect(at('0')).toBe(false));
    it('is not earned without costs', () => {
      expect(milestones({ ...japanDemo(), expenses: [] }, JAPAN_TODAY).saved).toBe(false);
    });
  });

  it('needs at least one planned stop, and a route needs two', () => {
    const one: TripPlan = { ...japanDemo(), stops: [japanDemo().stops[0]!] };
    const m = milestones(one, JAPAN_TODAY);
    expect([m.dest, m.route]).toEqual([true, false]);
    const none = milestones({ ...japanDemo(), stops: [] }, JAPAN_TODAY);
    expect([none.dest, none.itin, none.stays]).toEqual([false, false, false]);
  });

  it('does not ask for a bed on day trips', () => {
    const trip: TripPlan = {
      ...japanReady(),
      stops: [...japanReady().stops, { id: 'nara', nights: 0, state: 'planned', places: [] }],
    };
    expect(milestones(trip, JAPAN_TODAY).stays).toBe(true);
    const onlyDayTrip: TripPlan = {
      ...japanDemo(),
      stops: [{ id: 'nara', nights: 0, state: 'planned', places: [] }],
    };
    expect(milestones(onlyDayTrip, JAPAN_TODAY).stays).toBe(false);
  });

  describe('stays: every stop with nights has a bed (a stay cost on it or a stay spot)', () => {
    // The demo's Osaka (2 nights) is the only stop without a stay cost.
    const osaka = (patch: Partial<TripPlan['stops'][number]>): TripPlan => ({
      ...japanDemo(),
      stops: japanDemo().stops.map((stop) => (stop.id === 'osaka' ? { ...stop, ...patch } : stop)),
    });
    const withCost = (stopId: string | null, category: 'stay' | 'food' = 'stay'): TripPlan => ({
      ...japanDemo(),
      expenses: [
        ...japanDemo().expenses,
        { id: 'x', category, stopId, status: 'estimate', amount: fromDecimal('100', 'BRL') },
      ],
    });

    it('is missing while one stop has neither', () => {
      expect(milestones(japanDemo(), JAPAN_TODAY).stays).toBe(false);
      expect(stopsWithoutBed(japanDemo()).map((stop) => stop.id)).toEqual(['osaka']);
    });

    it('counts a spot of kind stay as the bed', () => {
      expect(milestones(osaka({ staySpot: true }), JAPAN_TODAY).stays).toBe(true);
      expect(stopsWithoutBed(osaka({ staySpot: true }))).toEqual([]);
    });

    it('counts a stay cost on that stop, never one on another stop, on the whole trip or of another kind', () => {
      expect(milestones(withCost('osaka'), JAPAN_TODAY).stays).toBe(true);
      expect(milestones(withCost(null), JAPAN_TODAY).stays).toBe(false);
      expect(milestones(withCost('tokyo'), JAPAN_TODAY).stays).toBe(false);
      expect(milestones(withCost('osaka', 'food'), JAPAN_TODAY).stays).toBe(false);
    });

    it('ignores draft stops', () => {
      expect(milestones(osaka({ state: 'draft' }), JAPAN_TODAY).stays).toBe(true);
    });

    it('holds exactly when some stop has nights and each such stop has a bed (property)', () => {
      const stop = fc.record({
        nights: fc.integer({ min: 0, max: 4 }),
        staySpot: fc.boolean(),
        stayCost: fc.constantFrom('none', 'here', 'elsewhere', 'trip'),
      });
      fc.assert(
        fc.property(fc.array(stop, { maxLength: 6 }), (route) => {
          const trip: TripPlan = {
            ...japanDemo(),
            stops: route.map((s, i) => ({
              id: `s${i}`,
              nights: s.nights,
              state: 'planned' as const,
              places: [],
              staySpot: s.staySpot,
            })),
            expenses: route.flatMap((s, i) =>
              s.stayCost === 'none'
                ? []
                : [
                    {
                      id: `e${i}`,
                      category: 'stay' as const,
                      stopId:
                        s.stayCost === 'here' ? `s${i}` : s.stayCost === 'trip' ? null : 'gone',
                      status: 'estimate' as const,
                      amount: fromDecimal('10', 'BRL'),
                    },
                  ],
            ),
          };
          const withNights = route.filter((s) => s.nights > 0);
          const allHaveBeds = withNights.every((s) => s.staySpot || s.stayCost === 'here');
          expect(stopsWithoutBed(trip).length === 0).toBe(allHaveBeds);
          expect(milestones(trip, JAPAN_TODAY).stays).toBe(withNights.length > 0 && allHaveBeds);
        }),
      );
    });
  });

  it('needs non-empty checklists for docs and check', () => {
    const m = milestones({ ...japanReady(), checklist: [] }, JAPAN_TODAY);
    expect([m.docs, m.check, m.ready]).toEqual([false, false, false]);
  });
});

describe('recordStamps', () => {
  const day1 = toLocalDate('2026-11-07');
  const day2 = toLocalDate('2026-12-01');

  it('records first-time stamps with today’s date, in display order', () => {
    const first = recordStamps(milestones(japanDemo(), day1), {}, day1);
    expect(first.newlyEarned).toEqual(['dest', 'route', 'budget', 'saved']);
    expect(first.stamps).toEqual({ dest: day1, route: day1, budget: day1, saved: day1 });
  });

  it('keeps original dates and never takes a stamp back', () => {
    const first = recordStamps(milestones(japanDemo(), day1), {}, day1);
    const later = milestones({ ...japanReady(), stops: japanReady().stops.slice(0, 1) }, day2);
    const second = recordStamps(later, first.stamps, day2);
    expect(later.route).toBe(false);
    expect(second.stamps.route).toBe(day1);
    expect(second.stamps.dest).toBe(day1);
    // Tokyo-only trip: route drops to false, but docs, stays, itinerary and checklist are newly complete.
    expect(second.newlyEarned).toEqual(['docs', 'stays', 'itin', 'check']);
    expect(second.stamps.docs).toBe(day2);
  });
});

describe('earnedStamps', () => {
  const day1 = toLocalDate('2026-11-07');

  it('keeps a recorded stamp earned when its condition no longer holds', () => {
    const { stamps } = recordStamps(milestones(japanDemo(), day1), {}, day1);
    // Every stop and cost removed: the trip meets none of its milestones any more.
    const now = milestones({ ...japanDemo(), stops: [], expenses: [] }, day1);
    expect(earned(now)).toEqual([]);
    expect(earned(earnedStamps(now, stamps))).toEqual(['dest', 'route', 'budget', 'saved']);
  });

  it('counts what the trip meets now, even before it is recorded', () => {
    expect(earned(earnedStamps(milestones(japanReady(), day1), {}))).toEqual([...MILESTONES]);
    expect(earned(earnedStamps(milestones({ ...japanDemo(), stops: [] }, day1), {}))).toEqual([
      'budget',
      'saved',
    ]);
  });
});
