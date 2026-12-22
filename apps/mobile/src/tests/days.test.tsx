import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { SnackbarProvider } from '../components/snackbar';
import Days from '../app/days';
import { renderApp } from './render';

type Place = {
  id: string;
  destinationId: string | null;
  name: string;
  minutes: number;
  day: number | null;
};
let mockRole = 'owner';
let mockStart: string | null = '2027-06-10';
let mockPlaces: Place[] = [];
const mockCalls: string[] = [];
const mockApi = {
  GET: jest.fn(async (path: string) => {
    if (path.endsWith('/day-ideas'))
      return {
        data: {
          stops: [
            {
              stopId: 's1',
              ideas: [{ name: 'Museu do Azulejo', kind: 'museum', minutes: 75 }],
              source: 'built-in',
              attribution: null,
            },
          ],
        },
      };
    return { data: { places: mockPlaces } };
  }),
  POST: jest.fn(async (path: string, { body }: { body?: Omit<Place, 'id' | 'day'> }) => {
    mockCalls.push(`POST ${path}`);
    mockPlaces = [...mockPlaces, { ...body!, id: `new-${mockPlaces.length}`, day: null }];
    return { data: { places: mockPlaces } };
  }),
  PATCH: jest.fn(
    async (
      _path: string,
      { params, body }: { params: { path: { placeId: string } }; body: { day: number | null } },
    ): Promise<{ data?: unknown; error?: unknown }> => {
      mockCalls.push(`PATCH ${params.path.placeId}`);
      mockPlaces = mockPlaces.map((p) =>
        p.id === params.path.placeId ? { ...p, day: body.day } : p,
      );
      return { data: { places: mockPlaces, stampsEarned: [] } };
    },
  ),
  DELETE: jest.fn(async (_path: string, { params }: { params: { path: { placeId: string } } }) => {
    mockCalls.push(`DELETE ${params.path.placeId}`);
    mockPlaces = mockPlaces.filter((p) => p.id !== params.path.placeId);
    return { data: { places: mockPlaces } };
  }),
};

jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/queries', () => ({
  ...jest.requireActual('../lib/queries'),
  useCurrentTrip: () => ({
    trip: { id: 't1', title: 'Portugal', startDate: mockStart, role: mockRole },
    loading: false,
  }),
  useDestinations: () => ({
    data: [
      {
        id: 's1',
        name: 'Lisboa',
        nights: 2,
        spots: [
          { name: 'Miradouro da Graça', kind: 'sight' },
          { name: 'Meu hotel', kind: 'stay' },
        ],
      },
    ],
    refetch: jest.fn(),
  }),
}));
jest.mock('../lib/session', () => ({ useSession: () => ({ api: mockApi }) }));
const mockFile: string[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: '' },
  File: class {
    uri = 'file:///trip.ics';
    create() {}
    async write(text: string) {
      await Promise.resolve();
      mockFile.push(text);
    }
  },
}));
jest.mock('expo-sharing', () => ({
  // The file must be whole by the time it is shared.
  shareAsync: jest.fn(async () => mockFile.push('shared')),
}));

const show = () =>
  renderApp(
    <SnackbarProvider>
      <Days />
    </SnackbarProvider>,
    'pt-BR',
  );

beforeEach(() => {
  mockRole = 'owner';
  mockStart = '2027-06-10';
  mockPlaces = [
    { id: 'p1', destinationId: 's1', name: 'Torre de Belém', minutes: 90, day: null },
    { id: 'p2', destinationId: 's1', name: 'Alfama', minutes: 120, day: 1 },
  ];
  mockCalls.length = 0;
  mockFile.length = 0;
});

describe('itinerary', () => {
  it('gives each day its date in words, its stop and its places', async () => {
    await show();
    expect(await screen.findByText('quinta-feira, 10 de junho')).toBeTruthy();
    expect(screen.getByText('Dia 3')).toBeTruthy();
    expect(screen.queryByText(/2027-06-10/)).toBeNull();
    expect(screen.getByText('Alfama')).toBeTruthy();
    expect(screen.getByText('1 h 30 · Lisboa')).toBeTruthy();
  });

  it('moves a place from its menu and puts it back with Undo', async () => {
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Opções de Torre de Belém' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Mudar de dia' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Dia 2,/ }));
    expect(await screen.findByText('Torre de Belém → Dia 2')).toBeTruthy();
    expect(mockPlaces[0]!.day).toBe(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(mockPlaces[0]!.day).toBeNull());
  });

  it('puts the place back and says so when a move is refused', async () => {
    mockApi.PATCH.mockResolvedValueOnce({ error: { code: 'VALIDATION_FAILED' } });
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Opções de Alfama' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Mudar de dia' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Dia 3,/ }));
    expect(await screen.findByText('Algo deu errado. Tente de novo.')).toBeTruthy();
    expect(mockPlaces.find((p) => p.id === 'p2')!.day).toBe(1);
  });

  it('adds a typed place straight to the day, filed under its stop', async () => {
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar lugar: Dia 2' }));
    await fireEvent.changeText(screen.getByLabelText('Nome do lugar'), 'Pastéis de Belém');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Adicionar lugar' })[0]!);
    await waitFor(() =>
      expect(mockPlaces.at(-1)).toMatchObject({
        name: 'Pastéis de Belém',
        destinationId: 's1',
        minutes: 60,
        day: 2,
      }),
    );
  });

  it('offers the map’s pins and the ideas near the stop, one tap each', async () => {
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar lugar: Dia 1' }));
    expect(await screen.findByText('Do seu mapa em Lisboa')).toBeTruthy();
    expect(screen.queryByText('Meu hotel')).toBeNull();
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Museu do Azulejo: Adicionar lugar: Dia 1' }),
    );
    await waitFor(() =>
      expect(mockPlaces.at(-1)).toMatchObject({ name: 'Museu do Azulejo', minutes: 75, day: 1 }),
    );
    expect(await screen.findByText('Museu do Azulejo → Dia 1')).toBeTruthy();
  });

  it('edits a place in its own spot: the new one lands before the old one goes', async () => {
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Opções de Alfama' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Editar' }));
    await fireEvent.changeText(screen.getByLabelText('Nome do lugar'), 'Alfama e Graça');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mockCalls).toHaveLength(3));
    expect(mockCalls).toEqual(['POST /v1/trips/{id}/day-places', 'PATCH new-2', 'DELETE p2']);
    expect(mockApi.PATCH).toHaveBeenLastCalledWith(
      '/v1/trips/{id}/day-places/{placeId}',
      expect.objectContaining({ body: { day: 1, beforeId: 'p2' } }),
    );
  });

  it('writes the whole calendar file before it shares it', async () => {
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar à agenda' }));
    await waitFor(() => expect(mockFile).toHaveLength(2));
    expect(mockFile[0]).toContain('BEGIN:VCALENDAR');
    expect(mockFile[1]).toBe('shared');
  });

  it('marks today while travelling', async () => {
    const now = new Date();
    mockStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    await show();
    expect(await screen.findByText('Hoje')).toBeTruthy();
  });

  it('shows someone who can only see the trip no way to change it', async () => {
    mockRole = 'viewer';
    await show();
    expect(await screen.findByText('Alfama')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Opções|Adicionar lugar|Mudar a data/ }),
    ).toBeNull();
  });
});
