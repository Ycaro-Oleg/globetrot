'use client';

import { useTranslations } from 'next-intl';
import { useState, type CSSProperties } from 'react';
import type { NotablePlaceView } from '../../../../lib/trips';
import { addPlace } from '../../days/actions';
import { DAY_PLAN_EVENT } from '../../days/day-plan-event';
import styles from './trip.module.css';

export type RecommendedItem = NotablePlaceView & { stopId: string; stopName: string };

/** A famous sight's usual visit: the Days screen starts it at an hour, and the person changes it there. */
const VISIT_MINUTES = 60;

/**
 * Famous places near the stops, with a photo of each (from the encyclopedia): the name opens its article, and the
 * plus adds it to the places to see ("No day" of its stop), where the Days view below picks it up at once.
 */
export function RecommendedPlaces({
  tripId,
  canEdit,
  items,
}: {
  tripId: string;
  canEdit: boolean;
  items: readonly RecommendedItem[];
}) {
  const t = useTranslations('workspace');
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const add = async (item: RecommendedItem, key: string) => {
    setBusy(key);
    const plan = await addPlace(tripId, {
      name: item.name,
      destinationId: item.stopId,
      minutes: VISIT_MINUTES,
    });
    setBusy(null);
    if (!plan) {
      setStatus(t('placeAddError'));
      return;
    }
    setAdded((current) => new Set(current).add(key));
    window.dispatchEvent(new CustomEvent(DAY_PLAN_EVENT, { detail: plan }));
    setStatus(t('placeAdded', { name: item.name }));
  };

  return (
    <div className={styles.recommended}>
      <h3 className={styles.recommendedTitle}>{t('recommendedTitle')}</h3>
      <ul className={styles.recommendedList}>
        {items.map((item) => {
          const key = `${item.stopId}:${item.name}`;
          const done = added.has(key);
          return (
            <li key={key} className={styles.placeCard}>
              {/* eslint-disable-next-line @next/next/no-img-element -- hotlinked from its source, which sizes it (ADR-0038) */}
              <img
                className={styles.placeImage}
                style={
                  item.photo.color
                    ? ({ '--photo-color': item.photo.color } as CSSProperties)
                    : undefined
                }
                src={item.photo.thumbUrl}
                alt=""
                loading="lazy"
                decoding="async"
              />
              <span className={styles.placeText}>
                <a
                  className={styles.placeName}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {item.name}
                </a>
                {item.stopName ? (
                  <span className={styles.placeNear}>
                    {t('recommendedNear', { stop: item.stopName })}
                  </span>
                ) : null}
              </span>
              {canEdit ? (
                <button
                  type="button"
                  className={styles.placeAdd}
                  data-done={done ? '' : undefined}
                  aria-label={
                    done
                      ? t('placeAddedShort', { name: item.name })
                      : t('placeAdd', { name: item.name })
                  }
                  disabled={done || busy === key}
                  onClick={() => void add(item, key)}
                >
                  <span aria-hidden="true">{done ? '✓' : '+'}</span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="sr-only" role="status">
        {status}
      </p>
    </div>
  );
}
