import { COUNTRY_HEADER, isSupportedLocale, startingCurrency } from '@globetrot/i18n';
import { getLocale } from 'next-intl/server';
import { headers } from 'next/headers';
import { getStoredPreferences } from './request-preferences';

/**
 * The currency a page's amounts start in: a signed-in person's own, else reais in Brazilian Portuguese or from
 * Brazil, else US dollars (`startingCurrency`, ADR-0043). Nothing is stored and every page keeps its switch.
 */
export async function getStartingCurrency(): Promise<string> {
  const stored = await getStoredPreferences();
  if (stored) return stored.currency;
  const [locale, requestHeaders] = await Promise.all([getLocale(), headers()]);
  return startingCurrency({
    locale: isSupportedLocale(locale) ? locale : 'en',
    country: requestHeaders.get(COUNTRY_HEADER),
  });
}
