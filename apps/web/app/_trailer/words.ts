import { addDays, toLocalDate } from '@globetrot/domain';
import { formatLocalDate, formatYearMonth, type SupportedLocale } from '@globetrot/i18n';
import type { useTranslations } from 'next-intl';
import type { PlacePhoto } from '../../lib/trips';
import { PLACES_SHOWN, stopDays, totals, type Scene, type TrailerStop } from './film';

/** What the film says, as plain text: the player puts it on the page and the video draws it. */

export interface Trailer {
  readonly title: string;
  readonly stops: readonly TrailerStop[];
  /** The exact start, for the people on the trip; a public link has only the month. */
  readonly startDate?: string | null;
  readonly startMonth?: string | null;
  /** The savings answer, when there is one. */
  readonly answer?: {
    readonly status: 'no-costs' | 'saving' | 'fully-saved';
    readonly readyMonth: string | null;
  } | null;
}

export interface Words {
  /** "Stop 2 of 4 · Italy", over the name. */
  readonly where: string | null;
  readonly title: string;
  readonly lead: string | null;
  readonly countdown: string | null;
  readonly places: readonly string[];
  readonly numbers: readonly { readonly label: string; readonly value: string }[];
}

export function wordsOf(
  scene: Scene,
  trailer: Trailer,
  t: ReturnType<typeof useTranslations<'trailer'>>,
  locale: SupportedLocale,
  /** For tests; in the browser, the person's local date. */
  today?: string,
): Words {
  const { stops, startDate, startMonth, answer } = trailer;
  const sum = totals(stops);
  const day = (offset: number) =>
    formatLocalDate(addDays(toLocalDate(startDate!), offset), locale, {
      day: 'numeric',
      month: 'short',
    });

  if (scene.kind === 'opening') {
    const left = startDate ? daysUntil(startDate, today) : 0;
    const when = startDate
      ? t('dates', { start: day(0), end: day(sum.nights) })
      : startMonth
        ? formatYearMonth(startMonth, locale)
        : null;
    return {
      where: null,
      title: trailer.title,
      lead: [t('sum', { nights: sum.nights, stops: stops.length }), when]
        .filter(Boolean)
        .join(', '),
      countdown: left > 0 ? t('daysLeft', { count: left }) : null,
      places: [],
      numbers: [],
    };
  }

  if (scene.kind === 'stop') {
    const stop = stops[scene.stop]!;
    const { from, to } = stopDays(stops)[scene.stop]!;
    const more = stop.places.length - PLACES_SHOWN;
    let country: string | null = null;
    try {
      country = stop.countryCode
        ? (new Intl.DisplayNames([locale], { type: 'region' }).of(stop.countryCode) ?? null)
        : null;
    } catch {
      /* an unknown code is left out */
    }
    const when = startDate
      ? from === to
        ? day(from - 1)
        : t('dates', { start: day(from - 1), end: day(to - 1) })
      : from === to
        ? t('day', { day: from })
        : t('days', { from, to });
    return {
      where: [t('stopOf', { number: scene.stop + 1, total: stops.length }), country]
        .filter(Boolean)
        .join(' · '),
      title: stop.name,
      lead: `${t('nights', { count: stop.nights })}, ${when}`,
      countdown: null,
      places: [
        ...stop.places.slice(0, PLACES_SHOWN),
        ...(more > 0 ? [t('more', { count: more })] : []),
      ],
      numbers: [],
    };
  }

  return {
    where: null,
    title:
      answer?.status === 'fully-saved'
        ? t('saved')
        : answer?.status === 'saving' && answer.readyMonth
          ? t('ready', { month: formatYearMonth(answer.readyMonth, locale) })
          : trailer.title,
    lead: null,
    countdown: null,
    places: [],
    numbers: (
      [
        ['nights', sum.nights],
        ['places', sum.places],
        ['countries', sum.countries],
        ['km', sum.km],
      ] as const
    )
      .filter(([, value]) => value > 0)
      .map(([key, value]) => ({
        label: t(`total.${key}`, { count: value }),
        value: `${key === 'km' ? '≈ ' : ''}${new Intl.NumberFormat(locale).format(value)}`,
      })),
  };
}

/**
 * The trip as a video for social media tells it, whoever makes it: the month instead of the dates (when a home
 * stands empty is nobody's business) and never the savings answer.
 */
export function forPosting({ title, stops, startDate, startMonth }: Trailer): Trailer {
  return { title, stops, startMonth: startMonth ?? startDate?.slice(0, 7) ?? null };
}

/** The author and the licence of a photo, as its source asks for them. */
export function creditOf(
  photo: PlacePhoto,
  t: ReturnType<typeof useTranslations<'workspace'>>,
): string {
  const name = photo.credit ?? t('photoUnknownAuthor');
  return photo.source === 'pexels'
    ? t('photoCreditPexels', { name })
    : t('photoCreditWikimedia', { name, license: photo.license ?? t('photoFreeLicense') });
}

/** Whole days from the person's today to the trip's first day. */
export function daysUntil(startDate: string, today?: string): number {
  const now = new Date();
  const from =
    today ??
    [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-');
  return Math.round(
    (Date.parse(`${startDate}T00:00Z`) - Date.parse(`${from}T00:00Z`)) / 86_400_000,
  );
}
