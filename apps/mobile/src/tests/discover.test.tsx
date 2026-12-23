import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import Discover from '../app/(tabs)/discover';
import { renderApp } from './render';

const mockPost = jest.fn();
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    api: { GET: async () => ({ data: { currency: 'BRL' } }), POST: mockPost },
  }),
}));

const openFirst = async () => {
  await renderApp(<Discover />, 'pt-BR');
  await fireEvent.press(screen.getAllByRole('button', { name: /^Ver o plano de São Paulo/ })[0]!);
};

describe('discover', () => {
  beforeEach(() => mockPost.mockReset());

  it('shows the stops, the nights and an estimate before it makes the trip', async () => {
    mockPost.mockResolvedValueOnce({ data: { id: 't9' } });
    await openFirst();
    expect(screen.getByText('Seu roteiro')).toBeTruthy();
    expect(screen.getAllByText(/noites/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^≈ R\$.*estimativa sem a passagem$/).length).toBeGreaterThan(0);
    expect(mockPost).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('radio', { name: '10 dias' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Planejar esta viagem' }));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/(tabs)'));
    expect(mockPost.mock.calls[0]?.[1]?.body).toMatchObject({
      destination: 'sao-paulo',
      days: 10,
      currency: 'BRL',
    });
  });

  it('says there is no connection and gives the button back', async () => {
    mockPost.mockRejectedValueOnce(new TypeError('Network request failed'));
    await openFirst();
    await fireEvent.press(screen.getByRole('button', { name: 'Planejar esta viagem' }));
    expect(await screen.findByText(/Sem conexão/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Planejar esta viagem' })).toBeEnabled();
  });

  it('a plan’s limit opens the offer', async () => {
    mockPost.mockResolvedValueOnce({ error: { code: 'TRIP_LIMIT_REACHED' } });
    await openFirst();
    await fireEvent.press(screen.getByRole('button', { name: 'Planejar esta viagem' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/offer'));
    expect(screen.queryByText('Seu roteiro')).toBeNull();
  });
});
