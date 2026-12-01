import { packageKey } from './purchases';

jest.mock('expo-constants', () => ({ expoConfig: { extra: {} } }));

describe('packageKey', () => {
  it('reads the plan from iOS and Google Play product ids', () => {
    expect(packageKey('explorer_yearly')).toBe('explorer:year');
    expect(packageKey('voyager:monthly')).toBe('voyager:month');
    expect(packageKey('credits_50')).toBeNull();
  });
});
