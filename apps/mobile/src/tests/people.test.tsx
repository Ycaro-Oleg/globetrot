import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert, Share, type AlertButton } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import People from '../app/people';
import { SnackbarProvider } from '../components/snackbar';
import { renderApp } from './render';

const TOKEN = 'AbCdEfGhIjKlMnOpQrSt_-';
const owner = { userId: 'u1', name: 'Marina', role: 'owner', you: true };
const guest = { userId: 'u2', name: 'Rafael', role: 'editor', you: false };

let mockPeople: Record<string, unknown>;
const mockPost = jest.fn();
const mockDelete = jest.fn(async () => ({ data: {} }));

jest.mock('../lib/queries', () => ({
  useCurrentTrip: () => ({
    trip: { id: 't1', title: 'Portugal' },
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR' }) }));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    status: 'signedIn',
    api: {
      GET: async () => ({ data: mockPeople }),
      POST: (...args: unknown[]) => mockPost(...args),
      DELETE: (...args: unknown[]) => mockDelete(...(args as [])),
    },
  }),
}));

const open = () =>
  renderApp(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 760 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <SnackbarProvider>
        <People />
      </SnackbarProvider>
    </SafeAreaProvider>,
    'pt-BR',
  );
/** Answers the system's dialog with its destructive button. */
const confirm = async (alert: jest.SpyInstance) => {
  const buttons = alert.mock.calls.at(-1)![2] as AlertButton[];
  await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
};

let alert: jest.SpyInstance;
let share: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockPeople = { members: [owner, guest], invites: [], guestLimit: null };
  mockPost.mockResolvedValue({
    data: { token: TOKEN, role: 'editor', expiresAt: '2026-12-29T12:00:00Z' },
  });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
});

describe('people on a trip', () => {
  it('sends an invite with the chosen role, and the same link the second time', async () => {
    await open();
    expect(await screen.findByText('Rafael')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Só ver' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Mandar o convite' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(mockPost).toHaveBeenCalledWith(
      '/v1/trips/{id}/invites',
      expect.objectContaining({ body: { role: 'viewer' } }),
    );
    expect(share).toHaveBeenCalledWith({
      message: expect.stringMatching(new RegExp(`Portugal.*/app/invite/${TOKEN}$`)),
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Mandar o convite de novo' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('offers the plans when the plan has no room, before and after asking the server', async () => {
    mockPeople = { members: [owner, guest], invites: [], guestLimit: 1 };
    await open();
    expect(await screen.findByText(/Seu plano não deixa entrar mais ninguém/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mandar o convite' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver planos' }));
    expect(router.push).toHaveBeenCalledWith('/offer');
  });

  it('says so when someone took the last place meanwhile', async () => {
    mockPost.mockResolvedValue({ error: { code: 'GUEST_LIMIT_REACHED' } });
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: 'Mandar o convite' }));
    expect(await screen.findByText(/Seu plano não deixa entrar mais ninguém/)).toBeTruthy();
    expect(share).not.toHaveBeenCalled();
  });

  it('asks before removing a person or cancelling an invite', async () => {
    mockPeople = {
      members: [owner, guest],
      invites: [{ id: 'i1', role: 'viewer', expiresAt: '2026-12-29T12:00:00Z' }],
      guestLimit: null,
    };
    await open();
    expect(await screen.findByText('Pode ver · vale até 29 de dezembro')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Remover Rafael' }));
    expect(mockDelete).not.toHaveBeenCalled();
    await confirm(alert);
    expect(mockDelete).toHaveBeenCalledWith('/v1/trips/{id}/members/{userId}', {
      params: { path: { id: 't1', userId: 'u2' } },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar este convite (Pode ver)' }));
    await confirm(alert);
    expect(mockDelete).toHaveBeenLastCalledWith('/v1/trips/{id}/invites/{inviteId}', {
      params: { path: { id: 't1', inviteId: 'i1' } },
    });
  });

  it('lets a guest leave, and shows them no invites', async () => {
    mockPeople = {
      members: [
        { ...owner, you: false },
        { ...guest, you: true },
      ],
      invites: [],
      guestLimit: null,
    };
    mockPost.mockResolvedValue({ data: { left: true } });
    await open();
    expect(await screen.findByText('Rafael (você)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mandar o convite' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Sair desta viagem' }));
    await confirm(alert);
    expect(mockPost).toHaveBeenCalledWith('/v1/trips/{id}/leave', {
      params: { path: { id: 't1' } },
    });
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/(tabs)'));
  });
});
