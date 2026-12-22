import {
  detectLocale,
  isSupportedLocale,
  LOCALE_COOKIE,
  type LocaleHints,
  type SupportedLocale,
} from '@globetrot/i18n';

export { LOCALE_COOKIE };

/**
 * The language of a request (business rules: Locale and currency). An explicit choice always wins: a signed-in
 * user's stored language, then the language cookie, which the language switch and `?lang=` links write (it is also
 * the fallback when a signed-in user's settings cannot be read). Someone who has chosen nothing gets the language
 * detected from the request: the browser's languages, then the edge's country, then English (`detectLocale`); a link
 * preview's program gets Portuguese. The detected language is never stored, so a later change of the browser's
 * language still applies.
 */
export function chooseLocale(
  cookieValue: string | undefined,
  stored: { readonly locale: string } | null,
  hints: LocaleHints,
): SupportedLocale {
  if (stored && isSupportedLocale(stored.locale)) return stored.locale;
  if (isSupportedLocale(cookieValue)) return cookieValue;
  return detectLocale(hints);
}

/** How the language cookie is stored, wherever it is set: a year, this site only, never readable by scripts. */
export function localeCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  } as const;
}
