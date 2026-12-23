import { router } from 'expo-router';
import { wasAsked } from './notifications';
import { takePendingLink } from './pending-link';

/** Goes somewhere as the only screen: back from there leaves the app, never returns to the first-run screens. */
export function startAt(path: '/offer' | '/notifications' | '/(tabs)' | '/sign-in' | '/welcome') {
  if (router.canDismiss()) router.dismissAll();
  router.replace(path);
}

/** The end of the first run: the app, and on top of it the link the person arrived with, if any. */
export async function enterApp() {
  const link = await takePendingLink();
  startAt('/(tabs)');
  if (link) router.push(link as '/(tabs)');
}

/** On from the offer: back to where it was opened from, else the next step of the first run. */
export async function leaveOffer() {
  if (router.canGoBack()) return router.back();
  if (await wasAsked()) await enterApp();
  else startAt('/notifications');
}
