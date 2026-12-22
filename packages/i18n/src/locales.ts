/** Officially supported interface languages (ADR-0008). Add a locale here and a catalog in `messages/`. */
export const SUPPORTED_LOCALES = ['en', 'pt-BR'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

/** Source language and final fallback. */
export const DEFAULT_LOCALE: SupportedLocale = 'en';

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

function canonical(tag: string): Intl.Locale | null {
  try {
    return new Intl.Locale(tag);
  } catch {
    return null;
  }
}

/**
 * The supported interface language that best matches the user's preferences, in priority order (e.g. from
 * `Accept-Language` or `navigator.languages`), or `null` when none of them is supported. An exact match wins;
 * otherwise the language alone is matched (`pt-PT` → `pt-BR`, `en-GB` → `en`).
 */
export function matchLocale(preferred: readonly string[]): SupportedLocale | null {
  const supported = SUPPORTED_LOCALES.map((tag) => ({ tag, locale: new Intl.Locale(tag) }));
  for (const tag of preferred) {
    const wanted = canonical(tag);
    if (!wanted) continue;
    const exact = supported.find((s) => s.locale.baseName === wanted.baseName);
    if (exact) return exact.tag;
    const sameLanguage = supported.find((s) => s.locale.language === wanted.language);
    if (sameLanguage) return sameLanguage.tag;
  }
  return null;
}

/**
 * Picks the best supported interface language for the user's preferences (`matchLocale`), falling back to
 * `DEFAULT_LOCALE`.
 *
 * This only chooses the UI language. It never implies a currency or a country (business rules: Locale and currency).
 */
export function negotiateLocale(preferred: readonly string[]): SupportedLocale {
  return matchLocale(preferred) ?? DEFAULT_LOCALE;
}

/**
 * At most this many entries of an `Accept-Language` header are read. Browsers send a handful; a longer header is
 * junk, and this keeps the work per request small.
 */
const MAX_ACCEPT_LANGUAGE_ENTRIES = 32;

/** Parses an HTTP `Accept-Language` header into tags ordered by quality. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(',', MAX_ACCEPT_LANGUAGE_ENTRIES)
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const quality = q ? Number(q.slice(2)) : 1;
      return { tag: tag.trim(), quality: Number.isFinite(quality) ? quality : 0, index };
    })
    .filter((entry) => entry.tag !== '' && entry.tag !== '*' && entry.quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index)
    .map((entry) => entry.tag);
}

/**
 * The request header in which the edge names the visitor's country: Cloudflare's IP geolocation, present only when
 * traffic passes through Cloudflare's proxy. Nothing else trusts it: a client could send it itself, and that only
 * changes the language of its own pages.
 */
export const COUNTRY_HEADER = 'cf-ipcountry';

/** Countries where Portuguese is the main official language (ISO 3166-1 alpha-2). */
const PORTUGUESE_SPEAKING_COUNTRIES: ReadonlySet<string> = new Set([
  'BR',
  'PT',
  'AO',
  'MZ',
  'CV',
  'GW',
  'ST',
  'TL',
]);

/**
 * The interface language a visitor's country points to, or `null`. Anything but one of those countries' codes
 * (absent, `XX` for unknown, `T1` for Tor, junk) gives `null`.
 */
export function localeForCountry(country: string | null | undefined): SupportedLocale | null {
  if (typeof country !== 'string') return null;
  return PORTUGUESE_SPEAKING_COUNTRIES.has(country.trim().toUpperCase()) ? 'pt-BR' : null;
}

/**
 * The programs that fetch a page to draw its link preview (X, WhatsApp, Facebook, Instagram, Telegram, LinkedIn, Slack,
 * Discord, Pinterest). WhatsApp's is matched from the start: nothing a person browses with begins with its name.
 */
const LINK_PREVIEW_AGENT =
  /^WhatsApp\/|facebookexternalhit|Facebot|Twitterbot|TelegramBot|LinkedInBot|Slackbot|Discordbot|Pinterestbot/i;

/** Whether a `User-Agent` header is a link preview's, not a person's browser. */
export function isLinkPreview(userAgent: string | null | undefined): boolean {
  return typeof userAgent === 'string' && LINK_PREVIEW_AGENT.test(userAgent.slice(0, 512));
}

/** What a request says about someone who has not chosen a language. Any value may be absent. */
export interface LocaleHints {
  /** The `Accept-Language` header: the person's own preference, set in their browser. */
  readonly acceptLanguage?: string | null | undefined;
  /** The edge's country header (`COUNTRY_HEADER`), when traffic passes through Cloudflare. */
  readonly country?: string | null | undefined;
  /** The `User-Agent` header, which tells a link preview from a person. */
  readonly userAgent?: string | null | undefined;
}

/**
 * The language for someone who has not chosen one (business rules: Locale and currency): the browser's languages
 * first, because they are the person's own preference; when they name no supported language, the country the edge
 * reports; otherwise the default. Like `negotiateLocale`, it chooses only the interface language, never a
 * country (`startingCurrency` reads it for the first currency shown).
 *
 * A link preview is for whoever sees the post, and its program has no language: it is in Portuguese, because
 * Globetrot is shared in Brazil first (the owner's decision of 2026-12-21).
 */
export function detectLocale({ acceptLanguage, country, userAgent }: LocaleHints): SupportedLocale {
  if (isLinkPreview(userAgent)) return 'pt-BR';
  return (
    matchLocale(parseAcceptLanguage(acceptLanguage)) ?? localeForCountry(country) ?? DEFAULT_LOCALE
  );
}

/**
 * The currency a language goes with (owner decision of 2026-12-02, ADR-0043): reais in Brazilian Portuguese, US
 * dollars in English. It is the price currency everywhere (the landing, the plan page, checkout, emails), and what a
 * new account's amounts start in; the currency of someone's own trips stays theirs to pick.
 */
export function startingCurrency(locale: string): 'BRL' | 'USD' {
  return locale === 'pt-BR' ? 'BRL' : 'USD';
}

/**
 * The cookie in which the web app remembers a visitor's explicit language choice (the language switch, a `?lang=`
 * link). A detected language is never written to it. The API reads it at sign-up to record the language the person
 * was using (the "sign-up locale"), and detects the language with `detectLocale` when there is none.
 */
export const LOCALE_COOKIE = 'globetrot_locale';

/** The supported locale named by `LOCALE_COOKIE` in a `Cookie` header, or `null`. Unknown values are ignored. */
export function localeFromCookieHeader(header: string | null | undefined): SupportedLocale | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1 || part.slice(0, separator).trim() !== LOCALE_COOKIE) continue;
    const value = part.slice(separator + 1).trim();
    return isSupportedLocale(value) ? value : null;
  }
  return null;
}
