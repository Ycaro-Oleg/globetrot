import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import TripHome from '../app/(tabs)/index';
import { renderApp } from './render';

const mockToday = { value: '2027-03-01' };
const mockData: Record<string, unknown> = {};
const mockPost = jest.fn(async (..._args: unknown[]) => ({ data: {} }) as object);
const mockPatch = jest.fn(async (..._args: unknown[]) => ({ data: {} }) as object);
const mockFeatures = { pip: true };

jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/client-config', () => ({
  useClientConfig: () => ({ features: mockFeatures, partners: {} }),
}));
jest.mock('../lib/today', () => ({
  ...jest.requireActual('../lib/today'),
  useToday: () => mockToday.value,
}));
jest.mock('../lib/session', () => {
  const api = {
    GET: jest.fn(async (path: string) =>
      path in mockData ? { data: mockData[path] } : { error: { code: 'INTERNAL' } },
    ),
    POST: (...args: unknown[]) => mockPost(...args),
    PATCH: (...args: unknown[]) => mockPatch(...args),
  };
  return { useSession: () => ({ api }) };
});
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));

const trip = (over: object = {}) => ({
  id: 't1',
  title: 'Portugal em família',
  startDate: '2027-03-10',
  currency: 'BRL',
  status: 'active',
  role: 'owner',
  ...over,
});
const spot = { name: 'Hotel Tejo', kind: 'stay', latitude: null, longitude: null, done: false };

function serve({ trips = [trip()], phase = 'one-month' }: { trips?: object[]; phase?: string }) {
  for (const key of Object.keys(mockData)) delete mockData[key];
  Object.assign(mockData, {
    '/v1/trips': { trips },
    '/v1/trips/{id}/destinations': {
      destinations: [
        { id: 'lis', placeKey: 'lis', name: 'Lisboa', nights: 2, spots: [spot] },
        { id: 'por', placeKey: 'por', name: 'Porto', nights: 1, spots: [] },
      ],
    },
    '/v1/trips/{id}/day-places': {
      places: [
        { id: 'p1', name: 'Torre de Belém', minutes: 90, day: 2, destinationId: 'lis' },
        { id: 'p2', name: 'Ribeira', minutes: 60, day: 3, destinationId: 'por' },
      ],
    },
    '/v1/trips/{id}/habit': {
      week: '2027-W09',
      checkedIn: null,
      streak: 3,
      suggested: { amount: '200.00', currency: 'BRL' },
      countdown: { daysLeft: 9, phase, tasks: ['esim', 'cards', 'transfers'] },
    },
    '/v1/trips/{id}/photos': {
      cover: {
        url: 'https://images.pexels.com/photos/1/a.jpeg?w=1920',
        thumbUrl: 'https://images.pexels.com/photos/1/a.jpeg?w=640',
        width: 1920,
        height: 1080,
        alt: 'Lisboa ao entardecer',
        color: '#885533',
        credit: 'Ana Souza',
        source: 'pexels',
        pageUrl: 'https://www.pexels.com/photo/1',
        license: null,
      },
      countryCode: 'PT',
      gallery: [],
      stops: [],
    },
    '/v1/trips/{id}/departure': { startDate: '2027-03-10', steps: [], total: 0, locked: 0 },
    '/v1/trips/{id}/share': { slug: null, showAmounts: false, showPlaces: false },
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockToday.value = '2027-03-01';
  mockFeatures.pip = true;
  serve({});
});

describe('before the trip', () => {
  it('opens on the name, the days to go, the four tools and Pip, with the photo credited', async () => {
    await renderApp(<TripHome />, 'pt-BR');
    expect(await screen.findByText('Portugal em família')).toBeTruthy();
    expect(await screen.findByText('Faltam 9 dias')).toBeTruthy();
    expect(await screen.findByText('Foto: Ana Souza · Pexels')).toBeTruthy();
    for (const [name, href] of [
      ['Mapa', '/board'],
      ['Dias', '/days'],
      ['Orçamento', '/budget'],
      ['Listas', '/lists'],
      ['Falar com o Pip', '/pip'],
    ] as const) {
      await fireEvent.press(screen.getByRole('button', { name }));
      expect(router.push).toHaveBeenLastCalledWith(href);
    }
    await fireEvent.press(screen.getByRole('button', { name: /^Portugal em família, Faltam/ }));
    expect(router.push).toHaveBeenLastCalledWith('/trips');
  });

  it('checks in the suggested amount in one tap, or the one the person types', async () => {
    await renderApp(<TripHome />, 'pt-BR');
    await fireEvent.press(await screen.findByRole('button', { name: /^Guardei R\$\s200$/ }));
    expect(mockPost).toHaveBeenCalledWith(
      '/v1/trips/{id}/checkin',
      expect.objectContaining({ body: { amount: '200.00' } }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Outro valor' }));
    const field = await screen.findByLabelText('Guardei (BRL)');
    await fireEvent.changeText(field, '1.4.5');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardei esta semana' }));
    expect(await screen.findByText('Digite um valor, como 150 ou 150,50.')).toBeTruthy();
    expect(mockPost).toHaveBeenCalledTimes(1);
    // The dot groups thousands, as people write it in Brazil: never one real and forty-five cents.
    await fireEvent.changeText(field, '1.450,50');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardei esta semana' }));
    await waitFor(() =>
      expect(mockPost).toHaveBeenLastCalledWith(
        '/v1/trips/{id}/checkin',
        expect.objectContaining({ body: { amount: '1450.50' } }),
      ),
    );
  });

  it('adds a task of the phase to the checklist', async () => {
    await renderApp(<TripHome />, 'pt-BR');
    await fireEvent.press(
      await screen.findByRole('button', { name: /^Adicionar ao checklist: Providencie um eSIM/ }),
    );
    expect(mockPost).toHaveBeenCalledWith(
      '/v1/trips/{id}/checklist',
      expect.objectContaining({
        body: { items: [{ group: 'packing', label: 'Providencie um eSIM ou chip local' }] },
      }),
    );
    expect(
      await screen.findByLabelText('Adicionado: Providencie um eSIM ou chip local'),
    ).toBeTruthy();
  });

  it('gives a viewer no way to edit, and leaves sharing to the owner', async () => {
    serve({ trips: [trip({ role: 'viewer', startDate: null })] });
    mockFeatures.pip = false;
    await renderApp(<TripHome />, 'pt-BR');
    expect(await screen.findByText('Sem datas ainda')).toBeTruthy();
    expect(await screen.findByText('Lisboa')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Definir a data de ida' })).toBeNull();
    expect(screen.queryByText('Compartilhar esta viagem')).toBeNull();
    expect(screen.queryByText('Editar no mapa')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Falar com o Pip' })).toBeNull();
  });
});

describe('on the trip', () => {
  it('puts the day first: its places with directions, where they sleep and tomorrow', async () => {
    mockToday.value = '2027-03-11';
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp(<TripHome />, 'pt-BR');
    expect(await screen.findByText('Hoje em Lisboa')).toBeTruthy();
    expect(screen.getAllByText('Dia 2 de 4').length).toBeGreaterThan(0);
    expect(await screen.findByText('Torre de Belém')).toBeTruthy();
    expect(screen.queryByText('Ribeira')).toBeNull();
    expect(screen.getByText('Hotel Tejo')).toBeTruthy();
    expect(screen.getByText('Amanhã: Porto, 1 lugar planejado.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Como chegar em Torre de Belém' }));
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/maps\/search.*Lisboa$/));
    // Neither a countdown at zero nor the week's saving while travelling.
    expect(screen.queryByText(/Falta/)).toBeNull();
    expect(screen.queryByText('A poupança da semana')).toBeNull();
  });

  it('welcomes them back after the last day', async () => {
    mockToday.value = '2027-03-20';
    await renderApp(<TripHome />, 'pt-BR');
    expect(await screen.findByText('Bem-vindo de volta')).toBeTruthy();
    expect(screen.getByText('Marque os lugares que visitou')).toBeTruthy();
    expect(screen.queryByText(/Falta/)).toBeNull();
  });
});

describe('which trip', () => {
  it('opens the archived trip the person chose, and offers to restore it', async () => {
    serve({
      trips: [trip(), trip({ id: 't2', title: 'Chile 2025', status: 'archived' })],
    });
    await AsyncStorage.setItem('globetrot.trip.current', JSON.stringify('t2'));
    await renderApp(<TripHome />, 'pt-BR');
    expect(await screen.findByText('Chile 2025')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar' }));
    expect(mockPatch).toHaveBeenCalledWith(
      '/v1/trips/{id}',
      expect.objectContaining({ body: { status: 'active' } }),
    );
  });

  it('falls back to an active trip, and says there is none only when that is known', async () => {
    serve({ trips: [trip({ id: 't2', title: 'Chile 2025', status: 'archived' }), trip()] });
    const first = await renderApp(<TripHome />, 'pt-BR');
    expect(screen.queryByText('Nenhuma viagem ainda')).toBeNull();
    expect(await screen.findByText('Portugal em família')).toBeTruthy();
    await first.unmount();

    delete mockData['/v1/trips'];
    const failed = await renderApp(<TripHome />, 'pt-BR');
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(screen.queryByText('Nenhuma viagem ainda')).toBeNull();
    await failed.unmount();

    serve({ trips: [] });
    await renderApp(<TripHome />, 'pt-BR');
    expect(await screen.findByText('Nenhuma viagem ainda')).toBeTruthy();
  });
});
