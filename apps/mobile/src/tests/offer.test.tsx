import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useIsFocused } from 'expo-router';
import Purchases from 'react-native-purchases';
import { loadOfferChoice, saveOfferChoice } from '../lib/offer';
import { identify, purchasesAvailable } from '../lib/purchases';
import { renderApp } from './render';
import Offer from '../app/offer';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
let mockLocale: 'en' | 'pt-BR' = 'en';
jest.mock('../lib/i18n', () => ({
  useLocale: () => ({ locale: mockLocale, setLocale: jest.fn() }),
  getCurrentLocale: () => mockLocale,
}));
let mockSession: unknown;
jest.mock('../lib/session', () => ({ useSession: () => mockSession }));
jest.mock('../lib/client-config', () => ({
  useClientConfig: () => ({ version: 1, features: { pip: true }, partners: {} }),
}));
jest.mock('../lib/purchases', () => ({
  ...jest.requireActual('../lib/purchases'),
  purchasesAvailable: jest.fn(() => true),
  openStore: jest.fn(async () => true),
  identify: jest.fn(async () => true),
  loadStore: jest.fn(async () => mockStore),
  buyPlan: (_api: unknown, pkg: unknown) => mockBuyPlan(pkg),
  buyOnce: (_api: unknown, product: unknown) => mockBuyOnce(product),
}));
const mockBuyPlan = jest.fn(async (_pkg: unknown) => 'bought');
const mockBuyOnce = jest.fn(async (_product: unknown) => 'bought');

const plan = (id: string, price: string, amount: number, trialDays = 7) => ({
  pkg: { product: { identifier: id } },
  price,
  amount,
  perMonth: id.endsWith('yearly') ? 'R$ 9,92' : null,
  trialDays,
});
const SOLD = {
  plans: {
    'explorer:year': plan('explorer:yearly', 'R$ 119,00', 119),
    'explorer:month': plan('explorer:monthly', 'R$ 14,90', 14.9),
    'voyager:year': plan('voyager:yearly', 'R$ 239,00', 239),
    'voyager:month': plan('voyager:monthly', 'R$ 29,90', 29.9),
  },
  pass: { identifier: 'trip_pass', priceString: 'R$ 49,00' },
  credits: [],
};
let mockStore: unknown = SOLD;

const billing = (patch: object = {}) => ({
  access: 'trial',
  overLimit: false,
  maxActiveTrips: 10,
  countedTrips: 1,
  passCredits: 0,
  passes: [],
  provider: null,
  trialDaysLeft: 7,
  ...patch,
});
const signIn = (account: object = billing(), post = jest.fn(async () => ({ data: {} }))) => {
  const GET = jest.fn(async (path: string) => {
    if (path === '/v1/me') return { data: { id: 'ana', name: 'Ana', email: 'ana@example.com' } };
    if (path === '/v1/me/billing') return { data: account };
    return {
      data: { trips: [{ id: 't1', title: 'Portugal', role: 'owner', status: 'planning' }] },
    };
  });
  mockSession = { status: 'signedIn', api: { GET, POST: post } };
  return post;
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockLocale = 'en';
  mockStore = SOLD;
  mockSession = { status: 'signedOut' };
  jest.mocked(purchasesAvailable).mockReturnValue(true);
  jest.mocked(router.canGoBack).mockReturnValue(false);
  await saveOfferChoice({ kind: 'free' });
});

describe('offer before an account', () => {
  it('highlights Explorer yearly with the store’s price after the trial, and how to cancel', async () => {
    await renderApp(<Offer />);
    expect(
      (await screen.findByRole('radio', { name: /^Explorer/ })).props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(screen.getByRole('button', { name: 'Try 7 days free' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Yearly, 33% off' })).toBeTruthy();
    expect(
      screen.getByText(
        /Free for 7 days, then R\$ 119,00 per year\. Renews automatically until you cancel in (Google Play|App Store)/,
      ),
    ).toBeTruthy();
  });

  it('says "Subscribe" with the price when the store has no free phase for this person', async () => {
    mockLocale = 'pt-BR';
    mockStore = {
      ...SOLD,
      plans: { 'explorer:year': plan('explorer:yearly', 'R$ 119,00', 119, 0) },
    };
    await renderApp(<Offer />, 'pt-BR');
    expect(await screen.findByRole('button', { name: 'Assinar: R$ 119,00 por ano' })).toBeTruthy();
    expect(screen.queryByText(/grátis por/i)).toBeNull();
  });

  it('keeps what was chosen for after the sign-up', async () => {
    await renderApp(<Offer />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Monthly' }));
    await fireEvent.press(screen.getByRole('button', { name: 'See Voyager' }));
    expect(screen.getByText(/then R\$ 29,90 per month/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Try 7 days free' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/sign-up'));
    expect(await loadOfferChoice()).toEqual({ kind: 'plan', plan: 'voyager', period: 'month' });
    expect(mockBuyPlan).not.toHaveBeenCalled();
  });

  it('shows no price, no store terms and no trial when nothing is sold', async () => {
    jest.mocked(purchasesAvailable).mockReturnValue(false);
    await renderApp(<Offer />, 'pt-BR');
    expect(await screen.findByText('Sua primeira semana tem tudo.')).toBeTruthy();
    expect(screen.queryByText(/R\$|US\$|Google Play|App Store/)).toBeNull();
    const buttons = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel);
    expect(buttons).toEqual(['Criar minha conta']);
  });
});

describe('offer with an account', () => {
  it('opens the purchase sheet once by itself for what was chosen before the sign-up', async () => {
    signIn();
    await saveOfferChoice({ kind: 'plan', plan: 'explorer', period: 'month' });
    await renderApp(<Offer />);
    await waitFor(() => expect(mockBuyPlan).toHaveBeenCalledTimes(1));
    expect(mockBuyPlan).toHaveBeenCalledWith(SOLD.plans['explorer:month'].pkg);
    expect(identify).toHaveBeenCalledWith('ana');
    expect(await loadOfferChoice()).toBeNull();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/notifications'));
  });

  it('leaves the store alone while it sits under the sign-up', async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    signIn();
    await saveOfferChoice({ kind: 'plan', plan: 'explorer', period: 'month' });
    await renderApp(<Offer />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    jest.mocked(useIsFocused).mockReturnValue(true);
    expect(mockBuyPlan).not.toHaveBeenCalled();
    expect(await loadOfferChoice()).toEqual({ kind: 'plan', plan: 'explorer', period: 'month' });
  });

  it('sells nothing to someone who already pays, on the web or in a store', async () => {
    signIn(billing({ access: 'explorer', provider: 'stripe' }));
    await saveOfferChoice({ kind: 'plan', plan: 'explorer', period: 'year' });
    await renderApp(<Offer />);
    expect(await screen.findByText('You are on Explorer.')).toBeTruthy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 500));
    });
    expect(mockBuyPlan).not.toHaveBeenCalled();
    expect(Purchases.purchasePackage).not.toHaveBeenCalled();
  });

  it('says a payment is pending, apart from a failure', async () => {
    signIn();
    mockBuyPlan.mockResolvedValueOnce('pending');
    await renderApp(<Offer />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try 7 days free' }));
    expect(await screen.findByText(/Your payment is being processed/)).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('sells the trip pass and uses it on the trip the person picks', async () => {
    const post = signIn();
    await renderApp(<Offer />, 'pt-BR');
    await fireEvent.press(await screen.findByRole('radio', { name: /^Passe da viagem/ }));
    expect(screen.getByText('Um pagamento único de R$ 49,00. Não renova.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Comprar o passe por R$ 49,00' }));
    await fireEvent.press(await screen.findByRole('button', { name: /^Portugal/ }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/v1/trips/{id}/pass/redeem', {
        params: { path: { id: 't1' } },
      }),
    );
  });
});
