/**
 * Links that reach the app from outside. The Android filters already leave a trip's stories image
 * (`/t/{slug}/story`) to the browser; if one arrives anyway (another launcher, the app's own scheme) it is handed
 * back, because it is a picture and not a screen. Never logs an address: an invite carries a secret.
 */
import * as WebBrowser from 'expo-web-browser';
import { webPage } from '../lib/env';

const STORY =
  /^(?:https?:\/\/[^/?#]+\/|[a-z][a-z0-9+.-]*:\/{2,3}|\/)t\/([\w-]{22})\/story\/?(?:[?#]|$)/i;

export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  const slug = STORY.exec(path)?.[1];
  if (!slug) return path;
  void WebBrowser.openBrowserAsync(webPage(`/t/${slug}/story`)).catch(() => undefined);
  return initial ? '/' : null;
}
