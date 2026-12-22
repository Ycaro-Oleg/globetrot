import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderApp } from './render';
import Profile from '../app/(tabs)/profile';

const mockShow = jest.fn();
jest.mock('../components/snackbar', () => ({ useSnackbar: () => ({ show: mockShow }) }));
jest.mock('../lib/i18n', () => ({
  useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }),
  getCurrentLocale: () => 'pt-BR',
}));
let mockSession: unknown;
jest.mock('../lib/session', () => ({ useSession: () => mockSession }));

const signIn = (patch: object) => {
  const billing = {
    access: 'free',
    provider: null,
    status: null,
    renewsAt: null,
    trialDaysLeft: 0,
    passCredits: 0,
    passes: [],
    credits: { total: 5, periodEnd: '2027-01-10T00:00:00.000Z' },
    ...patch,
  };
  mockSession = {
    status: 'signedIn',
    signOut: jest.fn(async () => undefined),
    api: {
      POST: jest.fn(async () => ({ data: {} })),
      GET: jest.fn(async (path: string) =>
        path === '/v1/me/billing'
          ? { data: billing }
          : { data: { id: 'ana', name: 'Ana', email: 'ana@example.com' } },
      ),
    },
  };
};

describe('profile', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lets someone whose store plan lapsed choose a plan again', async () => {
    signIn({ access: 'free', provider: 'play_store', status: 'canceled' });
    await renderApp(<Profile />, 'pt-BR');
    await fireEvent.press(await screen.findByRole('button', { name: 'Ver planos' }));
    expect(router.push).toHaveBeenCalledWith('/offer');
    expect(screen.queryByText(/Cobrado pela/)).toBeNull();
  });

  it('tells a web subscriber where the plan is managed, without a way to pay elsewhere', async () => {
    signIn({
      access: 'explorer',
      provider: 'stripe',
      status: 'active',
      renewsAt: '2027-02-03T00:00:00.000Z',
    });
    await renderApp(<Profile />, 'pt-BR');
    expect(await screen.findByText('Renova em 3 de fevereiro de 2027.')).toBeTruthy();
    expect(screen.getByText(/Você assinou pelo site/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ver planos' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Gerenciar assinatura' }));
    expect(mockShow).toHaveBeenCalledWith({
      message: expect.stringContaining('Você assinou pelo site'),
    });
  });

  it('always answers "Restore purchases", and offers a pass that was not used yet', async () => {
    signIn({ passCredits: 1 });
    await renderApp(<Profile />, 'pt-BR');
    expect(await screen.findByRole('button', { name: /^Usar meu passe/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar compras' }));
    await waitFor(() =>
      expect(mockShow).toHaveBeenCalledWith({
        message: 'As compras no app ainda não estão abertas.',
      }),
    );
  });
});
