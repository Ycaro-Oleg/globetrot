import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderApp } from './render';
import Offer from '../app/offer';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'en', setLocale: jest.fn() }) }));
jest.mock('../lib/session', () => ({ useSession: () => ({ status: 'signedOut' }) }));

describe('offer', () => {
  it('highlights Explorer yearly with the price after the trial and how to cancel', async () => {
    await renderApp(<Offer />);
    expect(await screen.findByText('Globetrot is free. Explorer takes you further.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Explorer/ }).props.accessibilityState).toMatchObject(
      { selected: true },
    );
    expect(
      screen.getByText(
        /Free for 7 days, then \$39\.99 per year\. Renews automatically until you cancel in (Google Play|App Store)/,
      ),
    ).toBeTruthy();
  });

  it('switches to monthly and to Voyager', async () => {
    await renderApp(<Offer />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Monthly' }));
    expect(screen.getByText(/then \$4\.99 per month/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'See Voyager' }));
    expect(screen.getByText(/then \$9\.99 per month/)).toBeTruthy();
  });

  it('continues to the account on the free plan', async () => {
    await renderApp(<Offer />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Continue with the free plan' }),
    );
    await screen.findByText('Globetrot is free. Explorer takes you further.');
    expect(router.replace).toHaveBeenCalledWith('/sign-up');
  });
});
