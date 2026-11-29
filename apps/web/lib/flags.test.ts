import { describe, expect, it } from 'vitest';
import { isInterestListEnabled, isPipEnabled } from './flags';

describe('isInterestListEnabled', () => {
  it('is off when the variable is missing, and on only for the exact value "true"', () => {
    expect(isInterestListEnabled({})).toBe(false);
    expect(isInterestListEnabled({ FEATURE_INTEREST_LIST: 'true' })).toBe(true);
    for (const value of ['false', 'on', '1', '', ' true']) {
      expect(isInterestListEnabled({ FEATURE_INTEREST_LIST: value })).toBe(false);
    }
  });
});

describe('isPipEnabled', () => {
  it('is off when the variable is missing', () => {
    expect(isPipEnabled({})).toBe(false);
  });

  it('is on only for the exact value "true"', () => {
    expect(isPipEnabled({ FEATURE_PIP: 'true' })).toBe(true);
    for (const value of ['false', 'TRUE', '1', 'yes', '', ' true']) {
      expect(isPipEnabled({ FEATURE_PIP: value })).toBe(false);
    }
  });
});
