import {
  addMonths,
  homeCity,
  money,
  minorUnitExponent,
  SUGGEST_MAX_DAYS,
  SUGGEST_MIN_DAYS,
  SUGGEST_RATE_CURRENCIES,
  toCurrencyCode,
  toLocalDate,
  yearMonthOf,
  type HomeCity,
  type LocalDate,
  type Money,
  type YearMonth,
} from '@globetrot/domain';
import { startingCurrency } from '@globetrot/i18n';
import { parseTypedAmount } from '../../lib/typed-amount';

/** "Where can I go?" has one address per language (ADR-0028), and its answers live in the address, to be shared. */
export type ReachLanguage = 'en' | 'pt';
export const REACH_LOCALE = { en: 'en', pt: 'pt-BR' } as const;
export const REACH_PATH = { en: '/where-can-i-go', pt: '/pra-onde-da' } as const;
export const REACH_IMAGE_PATH = {
  en: '/where-can-i-go/image',
  pt: '/pra-onde-da/imagem',
} as const;
export const REACH_PARAMS = {
  en: {
    from: 'from',
    monthly: 'monthly',
    saved: 'saved',
    days: 'days',
    by: 'by',
    currency: 'currency',
  },
  pt: {
    from: 'de',
    monthly: 'guardo',
    saved: 'tenho',
    days: 'dias',
    by: 'ate',
    currency: 'moeda',
  },
} as const;

/** The lengths offered; the address accepts any the planner does. */
export const REACH_DAYS = [4, 5, 7, 10, 15, 21] as const;
/** How far ahead a trip can be asked for, in months. */
export const REACH_MONTHS_AHEAD = 36;
const DEFAULT_FROM = { en: 'new-york', pt: 'sao-paulo' } as const;
const DEFAULT_DAYS = 7;
const DEFAULT_MONTHS_AHEAD = 12;
/** A first example to look at, in each currency: a few hundred reais, or about as much effort elsewhere. */
const DEFAULT_MONTHLY: Readonly<Record<string, number>> = {
  BRL: 500,
  MXN: 4000,
  JPY: 30_000,
  INR: 15_000,
};
const OTHER_MONTHLY = 200;
/** More than anyone types by accident, and small enough to stay a plain number. */
const MAX_AMOUNT = 10_000_000;

export interface ReachQuery {
  readonly language: ReachLanguage;
  readonly from: HomeCity;
  readonly days: number;
  readonly by: YearMonth;
  readonly monthly: Money;
  readonly saved: Money;
  readonly today: LocalDate;
  /** The visitor answered; otherwise the page shows an example. */
  readonly asked: boolean;
}

export type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

/** What the address asks for, each part falling back to the example's when it is missing or makes no sense. */
export function readReachQuery(
  params: SearchParams,
  language: ReachLanguage,
  now = new Date(),
): ReachQuery {
  const names = REACH_PARAMS[language];
  const value = (name: keyof typeof names) => {
    const raw = params[names[name]];
    return (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? '';
  };
  const locale = REACH_LOCALE[language];
  const today = toLocalDate(now.toISOString().slice(0, 10));
  const asked = value('currency');
  const currency = toCurrencyCode(
    (SUGGEST_RATE_CURRENCIES as readonly string[]).includes(asked)
      ? asked
      : startingCurrency(locale),
  );
  const unit = 10 ** minorUnitExponent(currency);
  const whole = (amount: number) => money(BigInt(amount * unit), currency);
  const amount = (name: 'monthly' | 'saved', fallback: number) => {
    const typed = value(name) ? parseTypedAmount(value(name), currency, locale) : null;
    if (!typed || typed.amountMinor < 0n) return whole(fallback);
    // Whole units: the address and the form stay short, and an estimate needs no cents.
    return whole(Math.min(MAX_AMOUNT, Math.round(Number(typed.amountMinor) / unit)));
  };
  const days = Number(value('days'));
  const month = yearMonthOf(today);
  const by = value('by');
  const inRange =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(by) && by >= month && by <= addMonths(month, REACH_MONTHS_AHEAD);
  return {
    language,
    from: homeCity(value('from')) ?? homeCity(DEFAULT_FROM[language])!,
    days:
      Number.isInteger(days) && days >= SUGGEST_MIN_DAYS && days <= SUGGEST_MAX_DAYS
        ? days
        : DEFAULT_DAYS,
    by: inRange ? (by as YearMonth) : addMonths(month, DEFAULT_MONTHS_AHEAD),
    monthly: amount('monthly', DEFAULT_MONTHLY[currency] ?? OTHER_MONTHLY),
    saved: amount('saved', 0),
    today,
    asked: value('from') !== '' && value('monthly') !== '',
  };
}

/** An amount as the address and the form carry it: whole units, no separators. */
export const plainAmount = (amount: Money) =>
  String(amount.amountMinor / 10n ** BigInt(minorUnitExponent(amount.currency)));

/** The query string that gives these answers back. */
export function reachSearch(query: ReachQuery): string {
  const names = REACH_PARAMS[query.language];
  const search = new URLSearchParams({
    [names.from]: query.from.id,
    [names.monthly]: plainAmount(query.monthly),
    ...(query.saved.amountMinor > 0n ? { [names.saved]: plainAmount(query.saved) } : {}),
    [names.days]: String(query.days),
    [names.by]: query.by,
    ...(query.monthly.currency === startingCurrency(REACH_LOCALE[query.language])
      ? {}
      : { [names.currency]: query.monthly.currency }),
  });
  return search.toString();
}
