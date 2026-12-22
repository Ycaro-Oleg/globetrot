import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import Trips from '../app/trips';
import { SnackbarProvider } from '../components/snackbar';
import { renderApp } from './render';

const trip = (id: string, title: string, status = 'active') => ({
  id,
  title,
  status,
  role: 'owner',
  currency: 'BRL',
  startDate: null,
});
let mockTrips: ReturnType<typeof trip>[] = [];
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();

jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    api: {
      GET: async (path: string) =>
        path === '/v1/trips' ? { data: { trips: mockTrips } } : { data: { currency: 'BRL' } },
      POST: mockPost,
      PATCH: mockPatch,
      DELETE: mockDelete,
    },
  }),
}));

const show = () =>
  renderApp(
    <SnackbarProvider>
      <Trips />
    </SnackbarProvider>,
    'pt-BR',
  );

describe('trips', () => {
  beforeEach(() => {
    mockTrips = [trip('t1', 'Portugal'), trip('t2', 'Chile', 'archived')];
    for (const mock of [mockPost, mockPatch, mockDelete]) mock.mockReset();
    jest.mocked(router.push).mockClear();
  });

  it('creates a trip in the person’s own currency', async () => {
    mockPost.mockResolvedValueOnce({ data: trip('t3', 'Japão') });
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Criar viagem' }));
    await fireEvent.changeText(screen.getByLabelText('Nome da viagem'), ' Japão ');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Criar viagem' })[0]!);
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/(tabs)'));
    expect(mockPost.mock.calls[0]?.[1]?.body).toEqual({ title: 'Japão', currency: 'BRL' });
    expect(mockPost.mock.calls[0]?.[1]?.headers['Idempotency-Key']).toBeTruthy();
  });

  it('a plan’s limit closes the form and opens the offer', async () => {
    mockPost.mockResolvedValueOnce({ error: { code: 'TRIP_LIMIT_REACHED' } });
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Criar viagem' }));
    await fireEvent.changeText(screen.getByLabelText('Nome da viagem'), 'Japão');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Criar viagem' })[0]!);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/offer'));
    expect(screen.queryByLabelText('Nome da viagem')).toBeNull();
  });

  it('archives with a way back', async () => {
    mockPost.mockResolvedValueOnce({ data: trip('t1', 'Portugal', 'archived') });
    mockPatch.mockResolvedValueOnce({ data: trip('t1', 'Portugal') });
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Opções de Portugal' }));
    expect(screen.queryByText('Excluir para sempre')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Arquivar/ }));
    expect(await screen.findByText('Portugal foi arquivada.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/v1/trips/{id}', {
        params: { path: { id: 't1' } },
        body: { status: 'active' },
      }),
    );
  });

  it('asks before deleting an archived trip and says what goes with it', async () => {
    mockDelete.mockResolvedValueOnce({ data: { ok: true } });
    await show();
    await fireEvent.press(await screen.findByRole('radio', { name: 'Arquivadas' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Opções de Chile' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir para sempre' }));
    expect(screen.getByText(/custos, poupança, listas/)).toBeTruthy();
    expect(mockDelete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir para sempre' }));
    expect(await screen.findByText('Viagem excluída.')).toBeTruthy();
  });
});
