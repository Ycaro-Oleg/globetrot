/** The Android app's package and scheme (apps/mobile/app.config.ts). */
const PACKAGE = 'br.com.globetrot.app';
const SCHEME = 'globetrot';

/**
 * The link that opens the app (`globetrot:///`), for someone who confirmed their email on an Android phone; null
 * anywhere else. It is written as an Android intent, not as the bare scheme, because the browser cannot tell whether
 * the app is installed: `fallback` opens then, instead of a button that does nothing
 * (https://developer.chrome.com/docs/android/intents). iPhones join when the app ships there.
 */
export function openAppLink(browser: string | null, fallback: URL): string | null {
  if (!/\bAndroid\b/.test(browser ?? '')) return null;
  const parts = [
    `scheme=${SCHEME}`,
    `package=${PACKAGE}`,
    `S.browser_fallback_url=${encodeURIComponent(fallback.toString())}`,
  ];
  return `intent:///#Intent;${parts.join(';')};end`;
}
