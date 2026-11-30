import { getLocale, getTranslations } from 'next-intl/server';
import type { CSSProperties } from 'react';
import type { DestinationView, PlacePhoto, TripPhotos } from '../../../../lib/trips';
import { AddPlaceButton } from './add-place-button';
import { RecommendedPlaces, type RecommendedItem } from './recommended-places';
import styles from './trip.module.css';

/**
 * The photos that bring the trip's document to life (ADR-0038). Each part waits for the one photos call on its
 * own (the page streams them in), and shows nothing when its photos are missing. Photos are hotlinked from their
 * source and credited where they show; the small ones are credited in "Photo credits" under the places.
 */

type Photos = Promise<TripPhotos | null>;
type Translate = Awaited<ReturnType<typeof getTranslations<'workspace'>>>;

/** "Photo: Jane Doe · Pexels", or with the licence for an encyclopedia photo. */
function credit(t: Translate, photo: PlacePhoto) {
  const name = photo.credit ?? t('photoUnknownAuthor');
  return photo.source === 'pexels'
    ? t('photoCreditPexels', { name })
    : t('photoCreditWikimedia', { name, license: photo.license ?? t('photoFreeLicense') });
}

/** Pexels resizes on its side: the same photo at a few widths, so a phone does not load the desktop one. */
function srcSet(photo: PlacePhoto) {
  if (photo.source !== 'pexels' || !/[?&]w=\d+/.test(photo.url)) return undefined;
  return [640, 1280, 1920]
    .map((width) => `${photo.url.replace(/([?&]w=)\d+/, `$1${width}`)} ${width}w`)
    .join(', ');
}

const tint = (photo: PlacePhoto): CSSProperties | undefined =>
  photo.color ? ({ '--photo-color': photo.color } as CSSProperties) : undefined;

/**
 * The banner behind the trip's name: a landscape of the country with the most nights, or its most beautiful
 * place (nature first, then a historic monument). Without any photo, the brand's halftone world stands in.
 */
export async function TripBanner({ photos }: { photos: Photos }) {
  const [data, t] = await Promise.all([photos, getTranslations('workspace')]);
  const cover = data?.cover;
  if (!cover) return <div className={styles.bannerPlain} aria-hidden="true" />;
  return (
    <figure className={styles.banner} style={tint(cover)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- hotlinked from its source, which sizes it (ADR-0038) */}
      <img
        className={styles.bannerImage}
        src={cover.url}
        srcSet={srcSet(cover)}
        sizes="100vw"
        alt={cover.alt}
        decoding="async"
        fetchPriority="high"
      />
      <figcaption className={styles.bannerCredit}>
        <a href={cover.pageUrl} target="_blank" rel="noopener noreferrer">
          {credit(t, cover)}
        </a>
      </figcaption>
    </figure>
  );
}

/** While the photos are on their way: the banner's room, so the card does not move when it arrives. */
export function TripBannerPending() {
  return <div className={styles.bannerPending} aria-hidden="true" />;
}

/**
 * "Explore Kyrgyzstan": photos to make the trip feel close. Stock photos of the country when the photo provider
 * is configured; otherwise the trip's most beautiful places (nature, historic monuments), each with its article
 * and a plus to add it to the places to see.
 */
export async function ExploreGallery({
  photos,
  tripId,
  stops,
  canEdit,
}: {
  photos: Photos;
  tripId: string;
  stops: readonly DestinationView[];
  canEdit: boolean;
}) {
  const [data, t, locale] = await Promise.all([photos, getTranslations('workspace'), getLocale()]);
  if (!data || data.gallery.length === 0) return null;
  let country = data.countryCode ?? '';
  try {
    country = new Intl.DisplayNames([locale], { type: 'region' }).of(country) ?? country;
  } catch {
    /* an unknown code reads as itself */
  }
  const stock = data.gallery.some((item) => item.photo.source === 'pexels');
  return (
    <section className={styles.section} aria-labelledby="explore-title">
      <div className={styles.sectionHead}>
        <h2 id="explore-title" className={styles.sectionTitle}>
          {t('exploreTitle', { place: country })}
        </h2>
        {stock ? (
          <a
            className={styles.sourceLink}
            href="https://www.pexels.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('photosFromPexels')}
          </a>
        ) : null}
      </div>
      <ul className={styles.gallery}>
        {data.gallery.map(({ photo, place }) => {
          const stopName = place ? stops.find((stop) => stop.id === place.stopId)?.name : null;
          return (
            <li key={photo.pageUrl} className={styles.galleryCard}>
              <span className={styles.galleryFrame}>
                {/* eslint-disable-next-line @next/next/no-img-element -- hotlinked from its source, which sizes it (ADR-0038) */}
                <img
                  className={styles.galleryImage}
                  style={tint(photo)}
                  src={photo.thumbUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                {place && canEdit ? (
                  <AddPlaceButton tripId={tripId} stopId={place.stopId} name={place.name} overlay />
                ) : null}
              </span>
              {place ? (
                <a
                  className={styles.galleryCaption}
                  href={place.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {place.name}
                </a>
              ) : (
                <p className={styles.galleryCaption}>{photo.alt || country}</p>
              )}
              {stopName ? (
                <span className={styles.placeNear}>{t('recommendedNear', { stop: stopName })}</span>
              ) : null}
              <a
                className={styles.galleryCredit}
                href={photo.pageUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {credit(t, photo)}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A stop's number on a photo of the place (or on a tint while there is none). */
export async function StopThumb({
  photos,
  stopId,
  index,
}: {
  photos: Photos;
  stopId: string;
  index: number;
}) {
  const data = await photos;
  const photo = data?.stops.find((stop) => stop.stopId === stopId)?.photo ?? null;
  return <StopBadge index={index} photo={photo} />;
}

export function StopBadge({ index, photo = null }: { index: number; photo?: PlacePhoto | null }) {
  return (
    <span
      className={styles.stopThumb}
      data-photo={photo ? '' : undefined}
      style={photo ? tint(photo) : undefined}
      aria-hidden="true"
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- hotlinked from its source, which sizes it (ADR-0038)
        <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" />
      ) : null}
      <span className={styles.stopNumber}>{index + 1}</span>
    </span>
  );
}

/** Famous places near the stops, each with its photo, to add to the places to see in one tap. */
export async function RecommendedPlacesSection({
  photos,
  tripId,
  stops,
  canEdit,
}: {
  photos: Photos;
  tripId: string;
  stops: readonly DestinationView[];
  canEdit: boolean;
}) {
  const data = await photos;
  const items: RecommendedItem[] = (data?.stops ?? []).flatMap((group) => {
    const stop = stops.find((candidate) => candidate.id === group.stopId);
    return group.places.map((place) => ({
      ...place,
      stopId: group.stopId,
      stopName: stop?.name ?? '',
    }));
  });
  if (items.length === 0) return null;
  return <RecommendedPlaces tripId={tripId} canEdit={canEdit} items={items} />;
}

/** Who took the small photos (the stops' and the recommended places'), each linking to the photo's page. */
export async function PhotoCredits({ photos }: { photos: Photos }) {
  const [data, t] = await Promise.all([photos, getTranslations('workspace')]);
  if (!data) return null;
  const shown = new Set(
    [data.cover, ...data.gallery.map((item) => item.photo)].map((photo) => photo?.pageUrl),
  );
  const small = new Map<string, PlacePhoto>();
  for (const group of data.stops) {
    for (const photo of [group.photo, ...group.places.map((place) => place.photo)]) {
      if (photo && !shown.has(photo.pageUrl)) small.set(photo.pageUrl, photo);
    }
  }
  if (small.size === 0) return null;
  return (
    <details className={styles.credits}>
      <summary>{t('photoCredits')}</summary>
      <ul>
        {[...small.values()].map((photo) => (
          <li key={photo.pageUrl}>
            {photo.alt ? `${photo.alt}: ` : ''}
            <a href={photo.pageUrl} target="_blank" rel="noopener noreferrer">
              {credit(t, photo)}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
