import { act, fireEvent, screen } from '@testing-library/react-native';
import { AppState, BackHandler, Linking } from 'react-native';
import Board from '../app/board';
import { SnackbarProvider } from '../components/snackbar';
import { renderApp } from './render';

const mockStop = (placeKey: string, name: string, nights: number, more = {}) => ({
  placeKey,
  name,
  countryCode: 'PT',
  region: null,
  latitude: 38.7,
  longitude: -9.1,
  nights,
  note: null,
  legMode: null,
  visited: false,
  spotRoute: false,
  spots: [],
  todos: [],
  photos: [],
  ...more,
});
const mockStops = [mockStop('lisbon', 'Lisboa', 2), mockStop('porto', 'Porto', 1)];
const mockPlace = {
  key: 'faro',
  name: 'Faro',
  countryCode: 'PT',
  region: 'Algarve',
  latitude: 37,
  longitude: -7.9,
  attribution: '',
};
let mockRole = 'owner';
const mockPut = jest.fn(async (..._args: unknown[]): Promise<unknown> => ({
  data: { destinations: [], stampedVisas: [] },
}));
const mockGet = jest.fn(async (..._args: unknown[]): Promise<unknown> => ({
  data: { places: [mockPlace] },
}));
const mockCamera = { setStop: jest.fn(async () => undefined) };
const mockMap = { unproject: jest.fn(async () => [-7.93, 37.02]) };

jest.mock('@maplibre/maplibre-react-native', () => {
  const { useEffect, useImperativeHandle } = jest.requireActual('react');
  const Pass = ({ children }: { children?: unknown }) => children ?? null;
  return {
    Map: ({ children, ref, onDidFinishLoadingStyle }: never) => {
      useImperativeHandle(ref, () => mockMap);
      useEffect(() => (onDidFinishLoadingStyle as () => void)(), [onDidFinishLoadingStyle]);
      return children;
    },
    Camera: ({ ref }: never) => {
      useImperativeHandle(ref, () => mockCamera);
      return null;
    },
    GeoJSONSource: Pass,
    Layer: () => null,
    Marker: Pass,
  };
});
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/queries', () => ({
  useCurrentTrip: () => ({ trip: { id: 't1', title: 'Portugal', role: mockRole }, loading: false }),
  useDestinations: () => ({ data: mockStops, isError: false, refetch: jest.fn() }),
}));
jest.mock('../lib/session', () => {
  const session = {
    api: { GET: (...a: unknown[]) => mockGet(...a), PUT: (...a: unknown[]) => mockPut(...a) },
    authHeaders: () => ({ authorization: 'Bearer t' }),
  };
  return { useSession: () => session };
});

const open = () =>
  renderApp(
    <SnackbarProvider>
      <Board />
    </SnackbarProvider>,
    'pt-BR',
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const wait = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const sent = (call = -1) =>
  (mockPut.mock.calls.at(call) as [string, { body: { destinations: typeof mockStops } }])[1].body
    .destinations;
const rows = () =>
  screen
    .getAllByRole('button', { name: /^\d+\. .+ noites?/ })
    .map((row) => row.props.accessibilityLabel);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockRole = 'owner';
});
afterEach(async () => {
  await act(async () => void (await jest.runOnlyPendingTimersAsync()));
  jest.useRealTimers();
});

describe('the route on the board', () => {
  it('shows a stop on the map from its row, and opens it with everything there is to change', async () => {
    await open();
    expect(rows()).toEqual(['1. Lisboa, 2 noites', '2. Porto, 1 noite']);
    await press(/1\. Lisboa, 2 noites/);
    expect(mockCamera.setStop).toHaveBeenCalledWith(
      expect.objectContaining({ center: [-9.1, 38.7] }),
    );
    expect(button(/1\. Lisboa, 2 noites/).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.queryByRole('button', { name: 'Descer Lisboa' })).toBeNull();
    await press('Detalhes de Lisboa');
    expect(button('Subir Lisboa').props.accessibilityState).toMatchObject({ disabled: true });
    expect(button('Mais uma noite em Lisboa')).toBeTruthy();
  });

  it('keeps the same stop open when it moves, saves after a pause and takes it back', async () => {
    await open();
    await press('Detalhes de Lisboa');
    await press('Descer Lisboa');
    expect(screen.getByText('2 de 2')).toBeTruthy();
    await press('Mais uma noite em Lisboa');
    await wait(900);
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(sent().map((s) => [s.name, s.nights])).toEqual([
      ['Porto', 1],
      ['Lisboa', 3],
    ]);
    await press('Desfazer');
    await press('Desfazer');
    expect(screen.getByText('1 de 2')).toBeTruthy();
  });

  it('saves a note as it is typed, at once when the app leaves the screen', async () => {
    const listen = jest.spyOn(AppState, 'addEventListener');
    await open();
    await press('Detalhes de Lisboa');
    await fireEvent.changeText(screen.getByLabelText('Nota: Lisboa'), 'Bonde 28 ');
    expect(mockPut).not.toHaveBeenCalled();
    const [, changed] = listen.mock.calls.find(([event]) => event === 'change')!;
    await act(async () => changed('background'));
    expect(sent()[0]?.note).toBe('Bonde 28');
  });

  it('says a save failed, keeps the edit and sends it again when asked', async () => {
    mockPut.mockRejectedValueOnce(new TypeError('Network request failed'));
    await open();
    await press('Detalhes de Porto');
    await press('Mais uma noite em Porto');
    await wait(900);
    expect(screen.getAllByText('Não salvou. Confira sua conexão.').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Tentar de novo' }).at(-1)!);
    await wait(0);
    expect(mockPut).toHaveBeenCalledTimes(2);
    expect(sent()[1]?.nights).toBe(2);
    expect(screen.queryByText('Não salvou. Confira sua conexão.')).toBeNull();
  });

  it('sends what is waiting when the board closes', async () => {
    const board = await open();
    await press('Detalhes de Porto');
    await press('Mais uma noite em Porto');
    expect(mockPut).not.toHaveBeenCalled();
    await board.unmount();
    expect(sent()[1]?.nights).toBe(2);
  });

  it('removes a stop and offers it back in its place', async () => {
    await open();
    await press('Detalhes de Lisboa');
    await press('Remover Lisboa');
    expect(rows()).toEqual(['1. Porto, 1 noite']);
    expect(screen.getByText('Lisboa saiu da sua rota.')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Desfazer' }).at(-1)!);
    expect(rows()).toEqual(['1. Lisboa, 2 noites', '2. Porto, 1 noite']);
  });

  it('closes an open stop with the phone’s back button instead of leaving', async () => {
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    await open();
    await press('Detalhes de Lisboa');
    let handled: boolean | null | undefined;
    await act(async () => {
      handled = (listen.mock.calls.at(-1)![1] as () => boolean)();
    });
    expect(handled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Descer Lisboa' })).toBeNull();
  });

  it('opens the phone’s maps with the way to the stop', async () => {
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await open();
    await press('Detalhes de Lisboa');
    await press(/Como chegar/);
    expect(openUrl).toHaveBeenCalledWith(expect.stringContaining('destination=38.7,-9.1'));
  });

  it('lets someone invited to look, look', async () => {
    mockRole = 'viewer';
    await open();
    expect(screen.queryByLabelText('Busque uma cidade ou lugar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fixar um lugar no mapa' })).toBeNull();
    await press('Detalhes de Lisboa');
    expect(screen.queryByRole('button', { name: 'Mais uma noite em Lisboa' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remover Lisboa' })).toBeNull();
    expect(screen.queryByLabelText('Nota: Lisboa')).toBeNull();
    expect(button(/Como chegar/)).toBeTruthy();
  });
});

describe('adding a stop', () => {
  const type = (text: string) =>
    fireEvent.changeText(screen.getByLabelText('Busque uma cidade ou lugar'), text);

  it('searches once the typing pauses, and one tap adds the place and shows the route', async () => {
    await open();
    await type('Fa');
    await type('Faro');
    await wait(290);
    expect(mockGet).not.toHaveBeenCalled();
    await wait(20);
    await wait(10);
    expect(mockGet).toHaveBeenCalledTimes(1);
    await press('Adicionar Faro, Algarve');
    expect(rows()).toContain('3. Faro, 1 noite');
    expect(mockCamera.setStop).toHaveBeenLastCalledWith(
      expect.objectContaining({ bounds: expect.any(Array) }),
    );
  });

  it('tells nothing found from no connection', async () => {
    mockGet.mockResolvedValueOnce({ data: { places: [] } });
    await open();
    await type('Xyzzy');
    await wait(310);
    await wait(10);
    expect(screen.getByText('Nada encontrado. Tente outro nome.')).toBeTruthy();
    mockGet.mockRejectedValueOnce(new TypeError('Network request failed'));
    await type('Faro');
    await wait(310);
    await wait(10);
    expect(screen.getByText(/Sem conexão/)).toBeTruthy();
    await press('Tentar de novo');
    await wait(10);
    expect(button('Adicionar Faro, Algarve')).toBeTruthy();
  });

  it('pins what is under the crosshair, and stays there when it has no name', async () => {
    mockGet.mockResolvedValueOnce({ data: { place: null } });
    await open();
    await press('Fixar um lugar no mapa');
    await press('Fixar aqui');
    expect(screen.getByText(/Não achamos um lugar com nome aqui/)).toBeTruthy();
    mockGet.mockResolvedValueOnce({ data: { place: mockPlace } });
    await press('Fixar aqui');
    await wait(900);
    expect(rows()).toContain('3. Faro, 1 noite');
    expect(sent()[2]).toMatchObject({ name: 'Faro', latitude: 37.02, longitude: -7.93 });
  });
});

describe('a stop’s photos and lists', () => {
  it('adds a place to see, and offers a removed one back', async () => {
    await open();
    await press('Detalhes de Lisboa');
    const field = screen.getByLabelText('Adicionar um lugar');
    await fireEvent.changeText(field, 'Torre de Belém');
    await fireEvent(field, 'submitEditing');
    expect(screen.getByRole('checkbox', { name: 'Torre de Belém' })).toBeTruthy();
    await press('Remover Torre de Belém');
    expect(screen.queryByRole('checkbox', { name: 'Torre de Belém' })).toBeNull();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Desfazer' }).at(-1)!);
    expect(screen.getByRole('checkbox', { name: 'Torre de Belém' })).toBeTruthy();
  });

  it('adds a photo from the gallery without losing an edit made while it uploads', async () => {
    await open();
    await press('Detalhes de Lisboa');
    await fireEvent.press(button('Adicionar fotos'));
    await press('Mais uma noite em Lisboa');
    await wait(10);
    expect(button('Remover foto 1')).toBeTruthy();
    expect(screen.getByLabelText('Foto em Lisboa')).toBeTruthy();
    await wait(900);
    expect(sent()[0]).toMatchObject({ nights: 3, photos: [expect.anything()] });
  });
});
