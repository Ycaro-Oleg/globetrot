/**
 * @globetrot/i18n: ICU message catalogs (en, pt-BR) and locale helpers (ADR-0008, docs/architecture/i18n.md).
 */
export {
  catalogs,
  flattenMessages,
  lookupMessage,
  type MessageKey,
  type MessageKeyOf,
  type Messages,
  type MessageTree,
} from './catalog';
export {
  formatLocalDate,
  formatMessage,
  formatYearMonth,
  MissingMessageError,
  type MessageValues,
} from './format';
export {
  COUNTRY_HEADER,
  DEFAULT_LOCALE,
  detectLocale,
  isLinkPreview,
  isSupportedLocale,
  LOCALE_COOKIE,
  localeForCountry,
  localeFromCookieHeader,
  matchLocale,
  negotiateLocale,
  parseAcceptLanguage,
  startingCurrency,
  SUPPORTED_LOCALES,
  type LocaleHints,
  type SupportedLocale,
} from './locales';
export { describeProblem, validateCatalogs, type CatalogProblem } from './validate';
