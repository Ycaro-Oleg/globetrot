import { describe, expect, it } from 'vitest';
import { EARNED_STAMPS_COOKIE, earnedStampsValue, readEarnedStamps } from './earned-stamps';

const TRIP = '0193c0a8-7b1e-7c4a-9e2f-3d5a6b7c8d99';

describe('stamps handed over by a cookie', () => {
  it('keeps the trip and its stamps, and nothing when there is nothing to celebrate', () => {
    expect(earnedStampsValue(TRIP, ['dest', 'route'])).toBe(`${TRIP}:dest,route`);
    expect(earnedStampsValue(TRIP, [])).toBeNull();
    // Only plain keys and a real id ever reach the cookie.
    expect(earnedStampsValue(TRIP, ['dest;x=1'])).toBeNull();
    expect(earnedStampsValue('not an id', ['dest'])).toBeNull();
  });

  it('reads them back for that trip only', () => {
    const cookie = `other=1; ${EARNED_STAMPS_COOKIE}=${encodeURIComponent(`${TRIP}:dest,route`)}; x=2`;
    expect(readEarnedStamps(cookie, TRIP)).toEqual(['dest', 'route']);
    expect(readEarnedStamps(cookie, '0193c0a8-0000-7000-8000-000000000000')).toEqual([]);
    expect(readEarnedStamps('other=1', TRIP)).toEqual([]);
  });
});
