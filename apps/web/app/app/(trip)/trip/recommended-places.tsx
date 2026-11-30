import { getTranslations } from 'next-intl/server';
import type { CSSProperties } from 'react';
import type { NotablePlaceView } from '../../../../lib/trips';
import { AddPlaceButton } from './add-place-button';
import styles from './trip.module.css';

export type RecommendedItem = NotablePlaceView & { stopId: string; stopName: string };

/**
 * Famous places near the stops, with a photo of each (from the encyclopedia): the name opens its article, and the
 * plus adds it to the places to see ("No day" of its stop), where the Days view below picks it up at once.
 */
export async function RecommendedPlaces({
  tripId,
  canEdit,
  items,
}: {
  tripId: string;
  canEdit: boolean;
  items: readonly RecommendedItem[];
}) {
  const t = await getTranslations('workspace');
  return (
    <div className={styles.recommended}>
      <h3 className={styles.recommendedTitle}>{t('recommendedTitle')}</h3>
      <ul className={styles.recommendedList}>
        {items.map((item) => (
          <li key={`${item.stopId}:${item.name}`} className={styles.placeCard}>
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
              <AddPlaceButton tripId={tripId} stopId={item.stopId} name={item.name} />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
