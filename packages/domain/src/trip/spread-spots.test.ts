import { describe, expect, it } from 'vitest';
import { spreadSpots } from './spread-spots';

const at = (name: string, longitude: number, kind: 'sight' | 'food' | 'stay' = 'sight') => ({
  name,
  kind,
  latitude: 0,
  longitude,
});
const daysOf = (plan: ReturnType<typeof spreadSpots>) =>
  Object.fromEntries(plan.map((place) => [place.name, place.day]));

describe('spreadSpots', () => {
  it('puts spots close to each other on the same day and leaves the last two days free', () => {
    const plan = spreadSpots([
      {
        id: 'a',
        nights: 3,
        spots: [at('a1', 0), at('far', 1), at('a2', 0.01), at('near far', 1.01)],
      },
    ]);
    // Three nights: days 1 and 2 are used, day 3 is free and day 4 is the departure.
    expect(daysOf(plan)).toEqual({ a1: 1, a2: 1, far: 2, 'near far': 2 });
  });

  it('keeps each stop’s spots on its own days, and the rest with no day', () => {
    const plan = spreadSpots([
      { id: 'a', nights: 2, spots: [at('a1', 0)] },
      { id: 'b', nights: 1, spots: [at('b1', 5)] },
    ]);
    expect(daysOf(plan)).toEqual({ a1: 1, b1: null });
    expect(plan.map((place) => place.stopId)).toEqual(['a', 'b']);
  });

  it('takes at most four a day, skips where the person sleeps, and gives each kind its time', () => {
    const many = Array.from({ length: 6 }, (_, index) => at(`s${index}`, index / 100));
    const plan = spreadSpots([
      { id: 'a', nights: 2, spots: [at('hotel', 0, 'stay'), at('lunch', 0.001, 'food'), ...many] },
    ]);
    expect(plan.some((place) => place.name === 'hotel')).toBe(false);
    expect(plan.filter((place) => place.day === 1)).toHaveLength(4);
    expect(plan.filter((place) => place.day === null)).toHaveLength(3);
    expect(plan.find((place) => place.name === 'lunch')?.minutes).toBe(60);
  });

  it('uses the only day of a one-night trip', () => {
    expect(daysOf(spreadSpots([{ id: 'a', nights: 1, spots: [at('a1', 0)] }]))).toEqual({ a1: 1 });
    expect(spreadSpots([])).toEqual([]);
    // A spot saved before kinds existed is a sight.
    const old = { name: 'old', latitude: null, longitude: null };
    expect(spreadSpots([{ id: 'a', nights: 1, spots: [old] }])).toEqual([
      { stopId: 'a', name: 'old', minutes: 120, day: 1 },
    ]);
  });
});
