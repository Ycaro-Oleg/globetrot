import { catalogs, COUNTRY_HEADER, isSupportedLocale } from '@globetrot/i18n';
import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { getStoredPreferences } from '../lib/request-preferences';
import { chooseLocale, LOCALE_COOKIE } from './locale';

export default getRequestConfig(async ({ locale: requested }) => {
  // The cookie is read through `cookies()`, not the request's header: after the language switch sets it, the page
  // rendered in the same response must already speak the new language.
  const [store, requestHeaders] = await Promise.all([cookies(), headers()]);

  // Only a signed-in visitor has stored settings, so anonymous requests make no API call.
  const stored = await getStoredPreferences();

  // A page that names its language (a shared trip's image in its owner's language, an itinerary at its
  // Portuguese or English address) gets that one; everything else follows the visitor.
  const locale =
    requested && isSupportedLocale(requested)
      ? requested
      : chooseLocale(store.get(LOCALE_COOKIE)?.value, stored, {
          acceptLanguage: requestHeaders.get('accept-language'),
          country: requestHeaders.get(COUNTRY_HEADER),
          userAgent: requestHeaders.get('user-agent'),
        });
  // The user's own time zone when they set one; UTC otherwise, which keeps server and client markup
  // identical (next-intl warns otherwise). Calendar dates are time-zone-free either way.
  return { locale, messages: catalogs[locale], timeZone: stored?.timeZone ?? 'UTC' };
});
