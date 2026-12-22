/**
 * The onboarding's answers and the savings answer built from them (before any account exists). The answers stay
 * on the device: they personalise the screens and become the first trip after sign-up (`/v1/trips/from-suggestion`,
 * like the web's `/app/start`). Amounts come from the domain catalog and are always estimates.
 */
import {
  estimatePlan,
  HOME_CITIES,
  homeCity,
  minorUnitExponent,
  money,
  SUGGEST_RATE_CURRENCIES,
  suggestedDestination,
  suggestPlan,
  toDecimalString,
  type CurrencyCode,
  type Money,
} from '@globetrot/domain';
import { startingCurrency } from '@globetrot/i18n';
import { readJson, removeKey, writeJson } from './storage';

export const PLANNING_ANSWERS = ['spreadsheet', 'notes', 'someone', 'notYet'] as const;
export const WHO_ANSWERS = ['solo', 'couple', 'friends', 'family'] as const;
export type PlanningAnswer = (typeof PLANNING_ANSWERS)[number];
export type WhoAnswer = (typeof WHO_ANSWERS)[number];

/** Trip length the plan assumes: long enough to see more than one city, inside the catalog's range. */
export const ONBOARDING_DAYS = 10;

export interface OnboardingAnswers {
  readonly planning: PlanningAnswer | null;
  /** A destination id from the domain catalog, or null for "not sure yet". */
  readonly destination: string | null;
  /** `YYYY-MM`, or null for "not sure yet". */
  readonly month: string | null;
  readonly who: WhoAnswer | null;
  /** Where they leave from (a `HOME_CITIES` id), or null: then the estimate leaves the way there out. */
  readonly origin?: string | null;
  /**
   * The currency the person picked on the savings screen, or null before they pick one: then it is the language's
   * starting currency (reais in Brazilian Portuguese, else US dollars; ADR-0043). Their pick always wins.
   */
  readonly currency: string | null;
}

export const EMPTY_ANSWERS: OnboardingAnswers = {
  planning: null,
  destination: null,
  month: null,
  who: null,
  origin: null,
  currency: null,
};

/** The currency the plan is shown and the first trip created in. */
export const currencyOf = (answers: OnboardingAnswers, locale: string): string =>
  answers.currency ?? startingCurrency(locale);

/** Where most people in Brazil fly out from, first in the list so few have to search. */
const BUSIEST = [
  'sao-paulo',
  'rio-de-janeiro',
  'brasilia',
  'belo-horizonte',
  'recife',
  'salvador',
  'fortaleza',
  'porto-alegre',
  'curitiba',
];

/** The departure cities to pick from: Brazil's first for someone reading in Portuguese, the rest first otherwise. */
export function homeCitiesFor(locale: string) {
  const place = (id: string) => (BUSIEST.includes(id) ? BUSIEST.indexOf(id) : BUSIEST.length);
  const brazil = HOME_CITIES.filter((city) => city.countryCode === 'BR').sort(
    (a, b) => place(a.id) - place(b.id),
  );
  const world = HOME_CITIES.filter((city) => city.countryCode !== 'BR');
  return locale === 'pt-BR' ? [...brazil, ...world] : [...world, ...brazil];
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** The cities a typed name fits, in either language, whatever the accents and the case. */
export function searchHomeCities(query: string, locale: string) {
  const wanted = plain(query);
  const cities = homeCitiesFor(locale);
  if (!wanted) return cities;
  return cities.filter((city) =>
    [city.pt, city.en].some((name) =>
      plain(name)
        .split(' ')
        .some((_, i, words) => words.slice(i).join(' ').startsWith(wanted)),
    ),
  );
}

/** The currencies the suggested plans can be shown in. */
export const PLAN_CURRENCIES: readonly string[] = SUGGEST_RATE_CURRENCIES;

/** The next twelve months as `YYYY-MM`, starting next month (a trip needs some time to save for). */
export function upcomingMonths(today: Date, count = 12): string[] {
  const months: string[] = [];
  for (let i = 1; i <= count; i++) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + i, 1));
    months.push(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return months;
}

/** Whole months from this month to `month` (at least 1). */
export function monthsUntil(month: string, today: Date): number {
  const [year, mon] = month.split('-').map(Number) as [number, number];
  const diff = (year - today.getUTCFullYear()) * 12 + (mon - 1 - today.getUTCMonth());
  return Math.max(1, diff);
}

export interface OnboardingPlan {
  readonly destinationName: string;
  readonly days: number;
  /** The plan's typical cost, in the chosen currency. An estimate. */
  readonly estimate: Money;
  /** What to set aside each month to get there by the chosen month, rounded up to a whole unit. */
  readonly monthly: Money | null;
}

/** The savings answer for the answers so far, or null without a destination from the catalog. */
export function onboardingPlan(
  answers: OnboardingAnswers,
  today: Date,
  locale: string,
): OnboardingPlan | null {
  if (!answers.destination) return null;
  const destination = suggestedDestination(answers.destination);
  const plan = suggestPlan({
    destination: answers.destination,
    likes: [],
    days: ONBOARDING_DAYS,
    comfort: 'comfort',
  });
  if (!destination || !plan) return null;
  // The same calculation as the web's onboarding and the trip it creates, so the number never changes on the way.
  const trip = estimatePlan(
    plan,
    homeCity(answers.origin),
    currencyOf(answers, locale) as CurrencyCode,
  );
  if (!trip) return null;
  const estimate = trip.middle;
  let monthly: Money | null = null;
  if (answers.month) {
    const unit = 10n ** BigInt(minorUnitExponent(estimate.currency as CurrencyCode));
    const months = BigInt(monthsUntil(answers.month, today));
    const perMonth = (estimate.amountMinor + months * unit - 1n) / (months * unit);
    monthly = money(perMonth * unit, estimate.currency);
  }
  return {
    destinationName: locale === 'pt-BR' ? destination.namePt : destination.name,
    days: ONBOARDING_DAYS,
    estimate,
    monthly,
  };
}

/** The body for `POST /v1/trips/from-suggestion`, or null when there is no destination to start from. */
export function firstTripBody(
  answers: OnboardingAnswers,
  today: Date,
  locale: 'en' | 'pt-BR',
  estimateLabel: string,
) {
  const plan = onboardingPlan(answers, today, locale);
  if (!plan || !answers.destination) return null;
  return {
    destination: answers.destination as 'japan',
    likes: [],
    days: plan.days,
    comfort: 'comfort' as const,
    ...(homeCity(answers.origin) ? { origin: answers.origin as 'sao-paulo' } : {}),
    currency: currencyOf(answers, locale),
    ...(plan.monthly ? { monthly: toDecimalString(plan.monthly) } : {}),
    estimateLabel,
    locale,
  };
}

const ANSWERS_KEY = 'globetrot.onboarding.answers';
const DONE_KEY = 'globetrot.onboarding.done';

export const loadAnswers = () => readJson<OnboardingAnswers>(ANSWERS_KEY, EMPTY_ANSWERS);
export const saveAnswers = (answers: OnboardingAnswers) => writeJson(ANSWERS_KEY, answers);
export const clearAnswers = () => removeKey(ANSWERS_KEY);
export const onboardingDone = () => readJson<boolean>(DONE_KEY, false);
export const markOnboardingDone = () => writeJson(DONE_KEY, true);
