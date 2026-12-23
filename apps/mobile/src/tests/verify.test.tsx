import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { pendingEmail, setPendingSignUp } from '../lib/pending-signup';
import { renderApp } from './render';
import SignIn from '../app/sign-in';
import SignUp from '../app/sign-up';
import Verify from '../app/verify';

const mockOpen = jest.fn();
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpen(url) }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ email: 'ana@example.com' }),
}));
jest.mock('../lib/google', () => ({ googleOffered: async () => false }));
const mockFinish = jest.fn(async () => undefined);
jest.mock('../lib/use-finish', () => ({ useFinishFunnel: () => mockFinish }));
const mockAuth = { signIn: jest.fn(), signUp: jest.fn(), resendVerification: jest.fn() };
jest.mock('../lib/session', () => ({ useSession: () => ({ auth: mockAuth }) }));

const SECRET = 'a long password';

describe('confirming the email', () => {
  beforeEach(() => jest.clearAllMocks());

  it('asks for the password when the app was closed in between', async () => {
    await renderApp(<Verify />, 'pt-BR');
    const check = await screen.findByRole('button', { name: 'Já confirmei meu e-mail' });
    expect(check.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByLabelText('Senha'), SECRET);
    mockAuth.signIn.mockResolvedValueOnce({ ok: true, value: 'token' });
    await fireEvent.press(screen.getByRole('button', { name: 'Já confirmei meu e-mail' }));
    await waitFor(() => expect(mockFinish).toHaveBeenCalledWith('token'));
    expect(mockAuth.signIn).toHaveBeenCalledWith('ana@example.com', SECRET);
  });

  it('signs in with what was typed at sign-in when that found the email unconfirmed', async () => {
    mockAuth.signIn.mockResolvedValueOnce({ ok: false, error: 'notVerified' });
    await renderApp(<SignIn />);
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'ana@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), SECRET);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/verify',
        params: { email: 'ana@example.com' },
      }),
    );
    await screen.unmount();
    await renderApp(<Verify />);
    mockAuth.signIn.mockResolvedValueOnce({ ok: true, value: 'token' });
    await fireEvent.press(await screen.findByRole('button', { name: 'I have confirmed my email' }));
    await waitFor(() => expect(mockFinish).toHaveBeenCalledWith('token'));
  });

  it('keeps the address and never the password on the phone', async () => {
    await setPendingSignUp('ana@example.com', SECRET);
    expect(await pendingEmail()).toBe('ana@example.com');
    const written = JSON.stringify(jest.mocked(SecureStore.setItemAsync).mock.calls);
    expect(written).toContain('ana@example.com');
    expect(written).not.toContain(SECRET);
  });
});

describe('creating the account', () => {
  it('says what continuing accepts, with both pages one tap away', async () => {
    await renderApp(<SignUp />, 'pt-BR');
    await fireEvent.press(await screen.findByText('Termos de uso'));
    await fireEvent.press(screen.getByText('Política de privacidade'));
    expect(mockOpen.mock.calls.flat()).toEqual([
      expect.stringMatching(/\/terms$/),
      expect.stringMatching(/\/privacy$/),
    ]);
  });
});
