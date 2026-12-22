import { DEFAULT_LOCALE } from '@globetrot/i18n';

/**
 * The public address of a shared trip. Shared in another language than the default, the link names it, so friends
 * open the page in the language the trip was written in (a link that names its language is the clicker's choice,
 * docs/architecture/i18n.md). With `watch` the link opens the trip's trailer at once.
 */
export function sharedTripUrl(origin: string, slug: string, locale: string, watch = false): string {
  const query = new URLSearchParams();
  if (watch) query.set('watch', '1');
  if (locale !== DEFAULT_LOCALE) query.set('lang', locale);
  return `${origin}/t/${slug}${query.size > 0 ? `?${query}` : ''}`;
}
