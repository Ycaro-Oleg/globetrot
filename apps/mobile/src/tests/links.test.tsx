import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import Invite from '../app/app/invite/[token]';
import SharedTrip from '../app/t/[slug]';
import { sketchPoints } from '../components/route-sketch';
import { takePendingLink } from '../lib/pending-link';
import { renderApp } from './render';

const ID = 'AbCdEfGhIjKlMnOpQrSt_-';
let mockStatus: 'signedIn' | 'signedOut';
let mockLocale: 'en' | 'pt-BR';
let mockParams: Record<string, string>;
const mockGet = jest.fn();
const mockPost = jest.fn();

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(() => false),
  },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: mockLocale }) }));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    status: mockStatus,
    api: {
      GET: (...args: unknown[]) => mockGet(...args),
      POST: (...args: unknown[]) => mockPost(...args),
    },
  }),
}));

const invite = {
  tripTitle: 'Portugal',
  ownerName: 'Marina',
  role: 'editor',
  joined: false,
  tripId: 't1',
};
const trip = {
  title: 'Portugal em 10 dias',
  locale: 'pt-BR',
  startMonth: '2027-06',
  totalNights: 5,
  stops: [
    { name: 'Lisboa', countryCode: 'PT', nights: 3, latitude: 38.7, longitude: -9.1 },
    { name: 'Porto', countryCode: 'PT', nights: 2, latitude: 41.1, longitude: -8.6 },
  ],
  savings: { status: 'saving', progressBasisPoints: 4200, readyMonth: '2027-05' },
  amounts: null,
  days: [{ day: 1, places: [{ name: 'Torre de Belém', stop: 'Lisboa', minutes: 90 }] }],
};
const ok = (data: unknown) => ({ data, response: { status: 200 } });
const missing = { error: { code: 'NOT_FOUND' }, response: { status: 404 } };

beforeEach(async () => {
  jest.clearAllMocks();
  mockStatus = 'signedIn';
  mockLocale = 'pt-BR';
  mockParams = { token: ID, slug: ID };
  await takePendingLink();
});

describe('an invite link', () => {
  beforeEach(() => mockGet.mockResolvedValue(ok(invite)));

  it('says who invited and to what, and joining opens that trip', async () => {
    mockPost.mockResolvedValue({ data: { id: 't1', title: 'Portugal' } });
    await renderApp(<Invite />, 'pt-BR');
    expect(await screen.findByText('Marina convidou você para planejar “Portugal”.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar na viagem' }));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/(tabs)'));
    expect(mockPost).toHaveBeenCalledWith('/v1/invites/{token}', {
      params: { path: { token: ID } },
    });
  });

  it('waits through the sign-up when there is no account yet', async () => {
    mockStatus = 'signedOut';
    await renderApp(<Invite />, 'pt-BR');
    expect(mockGet).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Criar minha conta' }));
    expect(router.push).toHaveBeenCalledWith('/sign-up');
    expect(await takePendingLink()).toBe(`/app/invite/${ID}`);
  });

  it('tells a full trip from a link that stopped working', async () => {
    mockPost.mockResolvedValue({ error: { code: 'GUEST_LIMIT_REACHED' } });
    const first = await renderApp(<Invite />, 'en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Join the trip' }));
    expect(await screen.findByText(/has every person its plan allows/)).toBeTruthy();
    await first.unmount();
    mockGet.mockResolvedValue(missing);
    await renderApp(<Invite />, 'en');
    expect(await screen.findByText(/does not work anymore/)).toBeTruthy();
  });
});

describe('a shared itinerary', () => {
  beforeEach(() => mockGet.mockResolvedValue(ok(trip)));

  it('reads without an account, and copying waits through the sign-up', async () => {
    mockStatus = 'signedOut';
    const maps = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp(<SharedTrip />, 'pt-BR');
    expect(await screen.findByText('Portugal em 10 dias')).toBeTruthy();
    expect(screen.getByText(/junho de 2027 · 5 noites · 2 paradas/)).toBeTruthy();
    expect(screen.getByText('Pronto para ir em maio de 2027')).toBeTruthy();
    expect(screen.getByText('Dia 1 · Lisboa')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver Torre de Belém no mapa' }));
    expect(maps).toHaveBeenCalledWith(
      expect.stringContaining('Torre%20de%20Bel%C3%A9m%2C%20Lisboa'),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Copiar este roteiro' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/sign-up'));
    expect(mockPost).not.toHaveBeenCalled();
    expect(await takePendingLink()).toBe(`/t/${ID}`);
  });

  it('copies into the account and opens the copy; a full free plan opens the offer', async () => {
    mockLocale = 'en';
    mockPost.mockResolvedValueOnce({ error: { code: 'TRIP_LIMIT_REACHED' } });
    mockPost.mockResolvedValueOnce({ data: { id: 't9' } });
    await renderApp(<SharedTrip />, 'en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Copy this itinerary' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/offer'));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy this itinerary' }));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/(tabs)'));
    const keys = mockPost.mock.calls.map((call) => call[1].headers['Idempotency-Key']);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
  });

  it('explains a link that is gone, without asking for a malformed one', async () => {
    mockParams = { slug: 'nope' };
    await renderApp(<SharedTrip />, 'pt-BR');
    expect(await screen.findByText('Este roteiro não está mais aqui')).toBeTruthy();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('draws the route inside its box, one place in the middle', () => {
    expect(sketchPoints(trip.stops.slice(0, 1))).toEqual([{ x: 164, y: 84 }]);
    for (const { x, y } of sketchPoints(trip.stops)) {
      expect(x).toBeGreaterThanOrEqual(32);
      expect(x).toBeLessThanOrEqual(296);
      expect(y).toBeGreaterThanOrEqual(32);
      expect(y).toBeLessThanOrEqual(136);
    }
  });
});
