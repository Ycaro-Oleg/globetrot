import type { ApiClient } from '@globetrot/api-client';
import { finishFunnel } from './funnel';
import { markAsked } from './notifications';
import { saveOfferChoice } from './offer';
import { EMPTY_ANSWERS, loadAnswers, saveAnswers } from './onboarding';
import { purchasesAvailable } from './purchases';

jest.mock('./purchases', () => ({ purchasesAvailable: jest.fn(() => false) }));
jest.mock('./notifications', () => {
  let asked = false;
  return { wasAsked: async () => asked, markAsked: async () => void (asked = true) };
});

const today = new Date('2026-12-22T12:00:00Z');
const answers = { ...EMPTY_ANSWERS, destination: 'portugal', month: '2027-06' };
const api = (POST: jest.Mock, PATCH = jest.fn(async () => ({ data: {} }))) =>
  ({ POST, PATCH }) as unknown as ApiClient;

describe('the end of the first run', () => {
  beforeEach(async () => {
    await saveAnswers(answers);
    await saveOfferChoice({ kind: 'free' });
  });

  it('makes the first trip, dated, and forgets the answers', async () => {
    const PATCH = jest.fn(async () => ({ data: {} }));
    const end = await finishFunnel(
      api(
        jest.fn(async () => ({ data: { id: 'trip-1' } })),
        PATCH,
      ),
      'pt-BR',
      '',
      today,
    );
    expect(end).toEqual({ trip: 'created', next: '/notifications' });
    expect(PATCH).toHaveBeenCalledWith(
      '/v1/trips/{id}',
      expect.objectContaining({ body: { startDate: '2027-06-01' } }),
    );
    expect(await loadAnswers()).toEqual(EMPTY_ANSWERS);
  });

  it.each([
    ['limit', async () => ({ error: { code: 'TRIP_LIMIT_REACHED' } })],
    ['failed', async () => ({ error: { code: 'INTERNAL' } })],
    [
      'offline',
      async () => {
        throw new TypeError('Network request failed');
      },
    ],
  ])('keeps the answers when it could not (%s)', async (reason, post) => {
    const end = await finishFunnel(api(jest.fn(post)), 'pt-BR', '', today);
    expect(end.trip).toBe(reason);
    expect(await loadAnswers()).toEqual(answers);
  });

  it('goes back to the offer only for a choice the store can carry out', async () => {
    const post = jest.fn(async () => ({ data: { id: 'trip-1' } }));
    await saveOfferChoice({ kind: 'pass' });
    jest.mocked(purchasesAvailable).mockReturnValueOnce(true);
    expect((await finishFunnel(api(post), 'en', '', today)).next).toBe('/offer');
    expect((await finishFunnel(api(post), 'en', '', today)).next).toBe('/notifications');
    await markAsked();
    expect((await finishFunnel(api(post), 'en', '', today)).next).toBe('/(tabs)');
  });
});
