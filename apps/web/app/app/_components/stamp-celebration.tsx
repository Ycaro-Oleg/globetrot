'use client';

import { MILESTONES, type MilestoneKey } from '@globetrot/domain';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { EARNED_STAMPS_COOKIE, readEarnedStamps } from '../../../lib/earned-stamps';
import { PipAvatar } from './pip-avatar';
import { ShareTripButton } from './share-trip-button';
import styles from './stamp-celebration.module.css';

/** Ring colour of each stamp: decoration only, the stamp's words say what it is. */
export const STAMP_INK: Record<MilestoneKey, string> = {
  dest: '#2563EB',
  route: '#0891B2',
  budget: '#059669',
  saved: '#047857',
  docs: '#B45309',
  stays: '#7C3AED',
  itin: '#DB2777',
  check: '#1C1C1E',
  ready: '#1D4ED8',
};

export type StampTrip = { readonly id: string; readonly title: string };

const STAMPS_EVENT = 'globetrot:stamps-earned';
const PASSPORT_PATH = '/app/lists';

/**
 * The stamps a change earned for the very first time, in display order, from what the API answered
 * (`stampsEarned`, `firstTime`). Anything else is ignored, so an older API (mid-deploy) celebrates nothing.
 */
export function earnedKeys(keys: readonly string[] | null | undefined): MilestoneKey[] {
  return MILESTONES.filter((key) => keys?.includes(key));
}

/**
 * Asks the app's frame to celebrate the stamps a change earned for the first time, from any screen (the budget,
 * the itinerary, the map, Pip). False when there is nothing to celebrate.
 */
export function celebrateStamps(
  keys: readonly string[] | null | undefined,
  trip: StampTrip,
): boolean {
  const earned = earnedKeys(keys);
  if (earned.length === 0 || typeof window === 'undefined') return false;
  window.dispatchEvent(new CustomEvent(STAMPS_EVENT, { detail: { keys: earned, trip } }));
  return true;
}

type Queued = { readonly key: MilestoneKey; readonly trip: StampTrip };

/**
 * A queue of stamp celebrations, one at a time. Focus goes back where it was once the last one closes (or to the
 * page when that element is gone).
 */
export function useStampQueue() {
  const [queue, setQueue] = useState<readonly Queued[]>([]);
  const opener = useRef<HTMLElement | null>(null);
  const open = useRef(false);
  const push = useCallback((keys: readonly MilestoneKey[], trip: StampTrip) => {
    if (keys.length === 0) return;
    // Where the focus was before the first celebration: it goes back there once the last one closes.
    if (!open.current && opener.current === null && document.activeElement instanceof HTMLElement) {
      opener.current = document.activeElement;
    }
    setQueue((current) => {
      const known = new Set(current.map((item) => `${item.trip.id}:${item.key}`));
      return [
        ...current,
        ...keys.filter((key) => !known.has(`${trip.id}:${key}`)).map((key) => ({ key, trip })),
      ];
    });
  }, []);
  const current = queue[0] ?? null;
  // Once the last celebration has left the page, the focus goes back (or to the page when that element is gone).
  useEffect(() => {
    if (current) {
      open.current = true;
      return;
    }
    if (!open.current) return;
    open.current = false;
    const back = opener.current;
    opener.current = null;
    if (back?.isConnected) back.focus();
    else document.getElementById('main')?.focus();
  }, [current]);
  const next = useCallback(() => setQueue((list) => list.slice(1)), []);
  const clear = useCallback(() => {
    // "See passport" moves on to the stamps: the focus does not go back.
    opener.current = null;
    setQueue([]);
  }, []);
  return { current, left: Math.max(0, queue.length - 1), push, next, clear };
}

/**
 * Celebrates the stamps any screen reports through `celebrateStamps`. It lives in the app's frame, so a stamp
 * earned on the budget, the itinerary, the map, Today or in Pip gets the same moment as on the lists, and so do the
 * stamps of a trip just made with stops (handed over by a cookie, read for the current `trip`). "See passport"
 * opens the trip's stamps.
 */
export function StampCelebrationHost({ trip = null }: { trip?: StampTrip | null }) {
  const { current, left, push, next, clear } = useStampQueue();
  const router = useRouter();
  const pathname = usePathname();
  const tripId = trip?.id ?? null;
  const tripTitle = trip?.title ?? '';

  // A trip just made on the server (from an example or a suggested plan) left its stamps in a cookie: celebrate
  // them on the trip's first page, once.
  useEffect(() => {
    if (!tripId) return;
    const keys = earnedKeys(readEarnedStamps(document.cookie, tripId));
    if (keys.length === 0) return;
    document.cookie = `${EARNED_STAMPS_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
    push(keys, { id: tripId, title: tripTitle });
  }, [tripId, tripTitle, push]);

  useEffect(() => {
    const onStamps = (event: Event) => {
      const detail = (event as CustomEvent<{ keys?: unknown; trip?: StampTrip }>).detail;
      if (!detail?.trip || !Array.isArray(detail.keys)) return;
      push(earnedKeys(detail.keys as string[]), detail.trip);
    };
    window.addEventListener(STAMPS_EVENT, onStamps);
    return () => window.removeEventListener(STAMPS_EVENT, onStamps);
  }, [push]);

  return (
    <StampCelebrationView
      current={current}
      left={left}
      onContinue={next}
      onPassport={() => {
        clear();
        if (pathname !== PASSPORT_PATH) router.push(`${PASSPORT_PATH}?tab=passport`);
      }}
    />
  );
}

/** The live line and, while a stamp is queued, its dialog. */
export function StampCelebrationView({
  current,
  left,
  onContinue,
  onPassport,
}: {
  current: Queued | null;
  left: number;
  onContinue: () => void;
  onPassport: () => void;
}) {
  const t = useTranslations('listsPage');
  const names = useTranslations('milestones');
  return (
    <>
      {/* Always on the page, so the words are read out when a stamp arrives, whatever has the focus. */}
      <p className="sr-only" role="status" aria-live="polite">
        {current ? t('celebrationLive', { name: names(current.key) }) : ''}
      </p>
      {current ? (
        <StampCelebration
          key={`${current.trip.id}:${current.key}`}
          milestone={current.key}
          trip={current.trip}
          left={left}
          onClose={onContinue}
          onPassport={onPassport}
        />
      ) : null}
    </>
  );
}

/**
 * The stamp drops onto the visa page (design handoff v2, "Lists": the celebration). A modal dialog: the focus starts
 * on Continue and stays inside, Escape continues, and with reduced motion the stamp simply appears.
 */
export function StampCelebration({
  milestone,
  trip,
  left = 0,
  onClose,
  onPassport,
}: {
  milestone: MilestoneKey;
  trip: StampTrip;
  /** How many more stamps wait after this one. */
  left?: number;
  onClose: () => void;
  onPassport: () => void;
}) {
  const t = useTranslations('listsPage');
  const names = useTranslations('milestones');
  const locale = useLocale();
  const name = names(milestone);
  const number = MILESTONES.indexOf(milestone) + 1;
  const dialog = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const today = new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date())
    .replace(/\./g, '');

  useEffect(() => {
    continueButton.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const reduced =
      document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduced && stamp.current?.animate) {
      stamp.current.animate(
        [
          { transform: 'rotate(-30deg) scale(2.4)', opacity: 0 },
          { transform: 'rotate(-6deg) scale(.92)', opacity: 1, offset: 0.55 },
          { transform: 'rotate(-9deg) scale(1.04)', offset: 0.75 },
          { transform: 'rotate(-8deg) scale(1)' },
        ],
        { duration: 700, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'both' },
      );
    }
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  /** Keeps Tab and Shift+Tab inside the dialog. */
  const trap = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !dialog.current) return;
    const focusable = [
      ...dialog.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href]'),
    ];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className={styles.celebration}>
      <div
        ref={dialog}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="celebration-title"
        aria-describedby="celebration-body"
        onKeyDown={trap}
      >
        <span className={styles.kicker}>
          {t('celebrationKicker')} · {String(number).padStart(2, '0')}
        </span>
        <div
          ref={stamp}
          className={styles.bigStamp}
          style={{ ['--ink' as string]: STAMP_INK[milestone] }}
          aria-hidden="true"
        >
          <span>{String(number).padStart(2, '0')}</span>
          <strong>{name}</strong>
          <span>{today}</span>
        </div>
        <PipAvatar size={104} pose="celebrate" />
        <h2 id="celebration-title">{t('celebrationTitle')}</h2>
        <p id="celebration-body">
          {t('celebrationBody', { name })}
          {left > 0 ? ` ${t('celebrationMore', { count: left })}` : ''}
        </p>
        <div className={styles.actions}>
          <button ref={continueButton} type="button" className={styles.cta} onClick={onClose}>
            {t('continue')}
          </button>
          <ShareTripButton tripId={trip.id} title={trip.title} className={styles.ghost} />
          <button type="button" className={styles.ghost} onClick={onPassport}>
            {t('seePassport')}
          </button>
        </div>
      </div>
    </div>
  );
}
