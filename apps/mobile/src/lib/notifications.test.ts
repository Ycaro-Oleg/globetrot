import { pathOf } from './notifications';

jest.mock('expo-notifications', () => ({}));
jest.mock('expo-device', () => ({ isDevice: false }));

describe('pathOf', () => {
  it('opens only screens the app knows', () => {
    expect(pathOf({ path: '/trips' })).toBe('/trips');
    expect(pathOf({ path: 'https://evil.example' })).toBe('/(tabs)');
    expect(pathOf(null)).toBe('/(tabs)');
  });
});
