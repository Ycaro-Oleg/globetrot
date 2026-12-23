import { router } from 'expo-router';
import { enterApp, leaveOffer } from './enter-app';
import { markAsked } from './notifications';
import { savePendingLink } from './pending-link';

jest.mock('./notifications', () => {
  let asked = false;
  return { wasAsked: async () => asked, markAsked: async () => void (asked = true) };
});

describe('leaving the first run', () => {
  beforeEach(() => jest.clearAllMocks());

  it('clears the first-run screens, then opens the link the person arrived with, once', async () => {
    const link = `/t/${'a'.repeat(22)}`;
    await savePendingLink(link);
    await enterApp();
    expect(router.dismissAll).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    expect(router.push).toHaveBeenCalledWith(link);
    await enterApp();
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('goes back from the offer when it was opened in the app, else on to the next step', async () => {
    await leaveOffer();
    expect(router.back).toHaveBeenCalledTimes(1);
    jest.mocked(router.canGoBack).mockReturnValue(false);
    await leaveOffer();
    expect(router.replace).toHaveBeenLastCalledWith('/notifications');
    await markAsked();
    await leaveOffer();
    expect(router.replace).toHaveBeenLastCalledWith('/(tabs)');
  });
});
