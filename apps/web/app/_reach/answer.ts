import { reachByCountry, whereCanIGo, type Reach, type ReachPlace } from '@globetrot/domain';
import { REACH_LOCALE, type ReachLanguage, type ReachQuery } from './query';

export interface ReachAnswer {
  readonly places: readonly ReachPlace[];
  readonly byCountry: ReadonlyMap<string, ReachPlace>;
  /** How many countries are ready in time, the person's own left out. */
  readonly countriesInTime: number;
}

export function reachAnswer(query: ReachQuery): ReachAnswer {
  const places = whereCanIGo({
    origin: query.from,
    days: query.days,
    saved: query.saved,
    monthly: query.monthly,
    by: query.by,
    today: query.today,
  });
  const byCountry = reachByCountry(places);
  const countriesInTime = [...byCountry].filter(
    ([code, { reach }]) => reach === 'in-time' && code !== query.from.countryCode,
  ).length;
  return { places, byCountry, countriesInTime };
}

/** "dezembro de 2027", or "dez. de 2027" in a list. */
export const monthName = (
  month: string,
  language: ReachLanguage,
  length: 'long' | 'short' = 'long',
) =>
  new Intl.DateTimeFormat(REACH_LOCALE[language], {
    month: length,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-15T12:00:00Z`));

export function countryNames(language: ReachLanguage): (code: string) => string {
  const names = new Intl.DisplayNames([REACH_LOCALE[language]], { type: 'region', style: 'short' });
  return (code) => names.of(code) ?? code;
}

export const cityName = (query: ReachQuery) =>
  query.language === 'pt' ? query.from.pt : query.from.en;

/** The map's fills outside the page (the images), the page's own colours in the day theme. */
export const REACH_FILL: Readonly<Record<Reach | 'none', string>> = {
  'in-time': '#047857',
  'within-6-months': '#34b98a',
  'within-a-year': '#a7e9cf',
  later: '#c3cbc8',
  none: '#e6e9eb',
};
