/**
 * Shaping the dashboard's pre-sales counts (#202, `presales` of `GET /v1/admin/metrics`) for its tables: totals
 * over both languages and shares. Numbers only; the API never sends a person.
 */
import type { paths } from '@globetrot/api-client';

export type Presales =
  paths['/v1/admin/metrics']['get']['responses'][200]['content']['application/json']['presales'];
export type OriginRow = Presales['byOrigin']['utmSource'][number];

export const PRESALES_LOCALES = ['en', 'pt-BR'] as const;
export type PresalesLocale = (typeof PRESALES_LOCALES)[number];
export const PRESALES_WEEKS = ['last7', 'previous7'] as const;
export type PresalesWeek = (typeof PRESALES_WEEKS)[number];

type ByLanguage<T> = Record<PresalesLocale, T>;

/** One field added up over both languages. */
export function bothLanguages<T extends Record<string, number>>(
  counts: ByLanguage<T>,
  field: keyof T,
): number {
  return PRESALES_LOCALES.reduce((sum, locale) => sum + (counts[locale][field] ?? 0), 0);
}

/** A whole-number percentage, or `null` when there is nothing to divide by (shown as a dash). */
export function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** An origin group's leads and sign-ups in one week, over both languages. */
export function originTotals(row: OriginRow, week: PresalesWeek) {
  return {
    leads: bothLanguages(row[week], 'leads'),
    signups: bothLanguages(row[week], 'signups'),
  };
}
