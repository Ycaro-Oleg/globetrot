'use client';

import { Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  lazy,
  Suspense,
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { StopPhotos } from './trailer-player';
import type { Trailer } from './words';
import styles from './watch-trip.module.css';

const loadPlayer = () => import('./trailer-player');
const TrailerPlayer = lazy(() => loadPlayer().then((mod) => ({ default: mod.TrailerPlayer })));

/**
 * "Watch the trip": opens the trailer, the plan played as a short film (docs/product/business-rules.md#the-trips-trailer).
 * The film's code, the map and the photos are only asked for when someone opens it. Nothing shows for a trip
 * without stops.
 */
export function WatchTrip({
  trailer,
  photos,
  shareSlug,
  action,
  startOpen = false,
  className,
}: {
  trailer: Trailer;
  /** The stops' photos, streamed by the page that already has them. */
  photos?: Promise<StopPhotos>;
  /** Or the public link to ask them for. */
  shareSlug?: string | undefined;
  action?: ReactNode;
  /** A link that leads straight to the film (`?watch=1`). */
  startOpen?: boolean;
  className?: string | undefined;
}) {
  const t = useTranslations('trailer');
  const locale = useLocale();
  const [open, setOpen] = useState(startOpen);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    // Opened by a link there is no focus to give back: it goes to the button that plays the film again.
    requestAnimationFrame(() => button.current?.focus());
  };
  // Never in the server's HTML: the film measures the screen.
  const inBrowser = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const load = useCallback(async (): Promise<StopPhotos> => {
    if (photos) return photos;
    if (!shareSlug) return [];
    const response = await fetch(
      `/v1/shared/${encodeURIComponent(shareSlug)}/photos?language=${locale === 'pt-BR' ? 'pt-BR' : 'en'}`,
    );
    return response.ok ? ((await response.json()) as { stops: StopPhotos }).stops : [];
  }, [photos, shareSlug, locale]);

  if (trailer.stops.length === 0) return null;
  return (
    <>
      <button
        ref={button}
        type="button"
        className={className ? `${styles.watch} ${className}` : styles.watch}
        onClick={() => setOpen(true)}
        onPointerEnter={() => void loadPlayer()}
        onFocus={() => void loadPlayer()}
      >
        <span className={styles.disc} aria-hidden="true">
          <Play size={14} fill="currentColor" strokeWidth={0} />
        </span>
        {t('watch')}
      </button>
      {open && inBrowser ? (
        <Suspense fallback={null}>
          <TrailerPlayer trailer={trailer} photos={load} action={action} onClose={close} />
        </Suspense>
      ) : null}
    </>
  );
}
