'use client';

import { tripDays, type LocalDate } from '@globetrot/domain';
import { MapPin, Navigation } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useId, useSyncExternalStore } from 'react';
import { AskPipLink } from '../_components/ask-pip-link';
import styles from './today.module.css';

export interface RoadStop {
  readonly id: string;
  readonly name: string;
  readonly nights: number;
}

export interface RoadPlace {
  readonly id: string;
  readonly name: string;
  readonly minutes: number;
  readonly day: number | null;
  readonly destinationId: string | null;
}

/** The person's own calendar date, read in the browser: the server does not know where they are. */
function localToday(): LocalDate {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` as LocalDate;
}
const subscribe = () => () => {};

/** A search link the phone opens in its maps app, for the place in its city. */
export function directionsUrl(place: string, stop: string | undefined): string {
  const query = stop ? `${place}, ${stop}` : place;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * While travelling: today's day of the trip, where the person is and what they planned for today, with a way to
 * get there from each place, then a look at tomorrow. Nothing planned today offers Pip (when on) and the itinerary.
 * Renders nothing outside the trip's dates. `today` is for tests; in the browser it is the person's local date.
 */
export function OnTheRoad({
  startDate,
  stops,
  places,
  pip,
  today: fixedToday,
}: {
  startDate: string | null;
  stops: readonly RoadStop[];
  places: readonly RoadPlace[];
  /** Whether Pip is switched on (FEATURE_PIP). */
  pip: boolean;
  today?: string;
}) {
  const t = useTranslations('todayPage.road');
  const id = useId();
  const browserToday = useSyncExternalStore(subscribe, localToday, () => null);
  const today = fixedToday ?? browserToday;
  if (!startDate || !today || stops.length === 0) return null;

  const days = tripDays({
    startDate: startDate as LocalDate,
    stops: stops.map((stop) => ({ ...stop, state: 'planned' as const, places: [] })),
  });
  const current = days.find((day) => day.date === today);
  if (!current) return null;
  const next = days.find((day) => day.index === current.index + 1) ?? null;
  const names = new Map(stops.map((stop) => [stop.id, stop.name]));
  const on = (day: number) => places.filter((place) => place.day === day);
  const todays = on(current.index);
  const stopName = names.get(current.stopId) ?? '';

  return (
    <section className={styles.card} aria-labelledby={`${id}-road`} data-road="">
      <p className={styles.eyebrow}>
        <MapPin aria-hidden="true" size={16} />
        {t('day', { day: current.index, total: days.length })}
      </p>
      <h2 id={`${id}-road`} className={styles.roadTitle}>
        {current.departure
          ? t('departure', { stop: stopName })
          : current.arrival
            ? t('arrival', { stop: stopName })
            : t('in', { stop: stopName })}
      </h2>
      {todays.length > 0 ? (
        <ol className={styles.road}>
          {todays.map((place) => (
            <li key={place.id}>
              <span>
                <strong>{place.name}</strong>
                <span className={styles.minutes}>{t('minutes', { minutes: place.minutes })}</span>
              </span>
              <a
                className={styles.ghost}
                href={directionsUrl(place.name, names.get(place.destinationId ?? '') ?? stopName)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation aria-hidden="true" size={15} />
                {t('directions')}
                <span className="sr-only">: {place.name}</span>
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.sub}>{t('empty')}</p>
      )}
      <div className={styles.links}>
        {pip ? <AskPipLink topic="today" /> : null}
        <Link className={styles.secondary} href="/app/trip#itinerary">
          {t('itinerary')}
        </Link>
      </div>
      {next ? (
        <p className={styles.hint}>
          {t('tomorrow', {
            stop: names.get(next.stopId) ?? '',
            count: on(next.index).length,
          })}
        </p>
      ) : (
        <p className={styles.hint}>{t('lastDay')}</p>
      )}
    </section>
  );
}
