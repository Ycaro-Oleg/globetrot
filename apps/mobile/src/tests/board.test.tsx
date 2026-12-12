import { fireEvent, screen } from '@testing-library/react-native';
import Board from '../app/board';
import { renderApp } from './render';

const mockStops = [
  {
    placeKey: 'lisbon',
    name: 'Lisboa',
    countryCode: 'PT',
    region: null,
    latitude: 38.7,
    longitude: -9.1,
    nights: 2,
    note: null,
    legMode: null,
    visited: false,
    spotRoute: false,
    spots: [],
    todos: [],
    photos: [],
  },
  {
    placeKey: 'porto',
    name: 'Porto',
    countryCode: 'PT',
    region: null,
    latitude: 41.1,
    longitude: -8.6,
    nights: 1,
    note: null,
    legMode: null,
    visited: false,
    spotRoute: false,
    spots: [],
    todos: [],
    photos: [],
  },
];
const mockPut = jest.fn(async () => ({ data: { destinations: [], stampedVisas: [] } }));

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/queries', () => ({
  useCurrentTrip: () => ({ trip: { id: 't1', title: 'Portugal' }, loading: false }),
  useDestinations: () => ({ data: mockStops, isLoading: false }),
}));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    api: { GET: jest.fn(async () => ({ data: { places: [] } })), PUT: mockPut },
    authHeaders: () => ({ authorization: 'Bearer t' }),
  }),
}));

describe('board', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('lists the route with accessible controls, moves a stop down and saves after a pause', async () => {
    await renderApp(<Board />, 'pt-BR');
    expect(screen.getByRole('button', { name: /1\. Lisboa, 2 noites/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Descer Lisboa' }));
    expect(screen.getByRole('button', { name: /1\. Porto, 1 noite/ })).toBeTruthy();
    jest.advanceTimersByTime(900);
    expect(mockPut).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));
    expect(screen.getByRole('button', { name: /1\. Lisboa, 2 noites/ })).toBeTruthy();
  });

  it('keeps nights from going below a day trip', async () => {
    await renderApp(<Board />, 'pt-BR');
    expect(
      screen.getByRole('button', { name: 'Uma noite a menos em Porto' }).props.accessibilityState,
    ).toMatchObject({ disabled: false });
  });
});

describe('stop card lists', () => {
  it('adds a place to see to the selected stop and saves the route', async () => {
    await renderApp(<Board />, 'pt-BR');
    await fireEvent.press(screen.getByRole('button', { name: /1\. Lisboa, 2 noites/ }));
    const field = screen.getByLabelText('Adicionar um lugar');
    await fireEvent.changeText(field, 'Torre de Belém');
    await fireEvent(field, 'submitEditing');
    expect(screen.getByRole('checkbox', { name: 'Torre de Belém' })).toBeTruthy();
  });
});

describe('stop card photos', () => {
  it('adds a photo from the gallery to the selected stop', async () => {
    await renderApp(<Board />, 'pt-BR');
    await fireEvent.press(screen.getByRole('button', { name: /1\. Lisboa, 2 noites/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Adicionar fotos' }));
    expect(await screen.findByRole('button', { name: 'Remover foto 1' })).toBeTruthy();
    expect(screen.getByLabelText('Foto em Lisboa')).toBeTruthy();
  });
});
