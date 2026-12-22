import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import Settings from '../app/settings';
import { SnackbarProvider } from '../components/snackbar';
import { renderApp } from './render';

const mockPatch = jest.fn();
const mockDelete = jest.fn();
const mockSignOut = jest.fn(async () => undefined);

jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('../lib/notifications', () => ({
  permissionGranted: async () => false,
  enableNotifications: jest.fn(async () => 'denied'),
  forgetPushToken: jest.fn(),
}));
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    signOut: mockSignOut,
    api: {
      GET: async (path: string) =>
        path === '/v1/me/preferences'
          ? {
              data: {
                currency: 'BRL',
                weeklyReminder: true,
                tripNotifications: true,
                departureReminder: false,
              },
            }
          : path === '/v1/me/billing'
            ? { data: { access: 'explorer', provider: 'play_store' } }
            : path === '/v1/me/export'
              ? { data: { exportedAt: '2026-12-22T00:00:00.000Z', data: {} } }
              : { data: { id: 'u1', email: 'ana@example.test' } },
      PATCH: mockPatch,
      DELETE: mockDelete,
    },
  }),
}));

const show = () =>
  renderApp(
    <SnackbarProvider>
      <Settings />
    </SnackbarProvider>,
    'pt-BR',
  );
const weekly = () => screen.getByRole('switch', { name: 'Lembrete semanal de economia' });

describe('settings', () => {
  beforeEach(() => {
    mockPatch.mockReset();
    mockDelete.mockReset();
  });

  it('switches a reminder off and saves it', async () => {
    mockPatch.mockResolvedValueOnce({ data: {} });
    await show();
    await waitFor(() => expect(weekly()).toBeChecked());
    await fireEvent.press(weekly());
    await waitFor(() => expect(weekly()).not.toBeChecked());
    expect(mockPatch).toHaveBeenCalledWith('/v1/me/preferences', {
      body: { weeklyReminder: false },
    });
    expect(screen.getByRole('switch', { name: 'Avisos até o embarque' })).not.toBeChecked();
  });

  it('puts the switch back when there is no connection, and it still works', async () => {
    mockPatch.mockRejectedValueOnce(new TypeError('Network request failed'));
    await show();
    await waitFor(() => expect(weekly()).toBeChecked());
    await fireEvent.press(weekly());
    expect(await screen.findByText(/Sem conexão/)).toBeTruthy();
    expect(weekly()).toBeChecked();
    expect(weekly()).toBeEnabled();
  });

  it('says where to allow notifications when the phone refuses them', async () => {
    await show();
    await fireEvent.press(screen.getByRole('switch', { name: 'Notificações neste celular' }));
    expect(await screen.findByRole('button', { name: 'Ajustes do celular' })).toBeTruthy();
  });

  it('writes the whole export before sharing it', async () => {
    const steps: string[] = [];
    jest.mocked(File).mockImplementationOnce(
      () =>
        ({
          uri: 'file:///cache/export.json',
          create: jest.fn(),
          write: async () => {
            await new Promise((done) => setTimeout(done, 5));
            steps.push('written');
          },
        }) as never,
    );
    jest.mocked(Sharing.shareAsync).mockImplementationOnce(async () => void steps.push('shared'));
    await show();
    await fireEvent.press(screen.getByRole('button', { name: /^Exportar meus dados/ }));
    await waitFor(() => expect(steps).toEqual(['written', 'shared']));
  });

  it('deletes the account only after the email is typed, with the store’s subscription in sight', async () => {
    mockDelete.mockResolvedValueOnce({ data: { ok: true } });
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir minha conta' }));
    expect(
      await screen.findByRole('button', { name: 'Gerenciar a assinatura na Google Play' }),
    ).toBeTruthy();
    const confirm = screen.getByRole('button', { name: 'Excluir para sempre' });
    expect(confirm).toBeDisabled();
    await fireEvent.changeText(
      screen.getByLabelText('Para confirmar, digite seu e-mail: ana@example.test'),
      'Ana@example.test',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir para sempre' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/welcome'));
    expect(mockSignOut).toHaveBeenCalled();
  });
});
