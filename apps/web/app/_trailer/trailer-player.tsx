'use client';

import { addDays, distanceKm, toLocalDate } from '@globetrot/domain';
import { formatLocalDate, formatYearMonth, type SupportedLocale } from '@globetrot/i18n';
import {
  Bus,
  Car,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Pause,
  Play,
  RotateCcw,
  Ship,
  TrainFront,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { track } from '../../lib/analytics';
import type { PlacePhoto } from '../../lib/trips';
import { BRAND_PLANE } from '../brand-mark-svg';
import { Logomark } from '../logomark';
import { SITE_NAME } from '../site';
import {
  buildScenes,
  clamp01,
  easeOut,
  filmLength,
  frameAt,
  nextTime,
  onArc,
  PLACES_SHOWN,
  previousTime,
  sceneAt,
  setUpCamera,
  stopDays,
  totals,
  WINDOW_CLOSE,
  WINDOW_OPEN,
  type Camera,
  type Scene,
  type Screen,
  type TrailerStop,
} from './film';
import { drawMap, loadLand, type MapInk } from './trailer-map';
import styles from './trailer.module.css';

export type StopPhotos = readonly (PlacePhoto | null)[];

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

const VEHICLES: Partial<Record<NonNullable<TrailerStop['legMode']>, LucideIcon>> = {
  train: TrainFront,
  bus: Bus,
  car: Car,
  boat: Ship,
  walk: Footprints,
};
/** With no way of travel chosen, a hop shorter than this goes by road and the rest by plane. */
const ROAD_KM = 250;

function vehicleOf(from: TrailerStop | undefined, to: TrailerStop | undefined): LucideIcon | null {
  if (!from || !to) return null;
  if (from.legMode && from.legMode !== 'other') return VEHICLES[from.legMode] ?? null;
  return distanceKm(from, to) < ROAD_KM ? Car : null;
}

const lessMotion = () =>
  document.documentElement.dataset.motion === 'reduced' ||
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** The trailer, over the whole screen: a modal dialog that Escape closes and that gives the focus back. */
export function TrailerPlayer({
  trailer,
  photos,
  action,
  onClose,
}: {
  trailer: Trailer;
  photos: () => Promise<StopPhotos>;
  /** What to do with the trip at the end: share it, or copy it. */
  action?: ReactNode;
  onClose: () => void;
}) {
  const t = useTranslations('trailer');
  return (
    <ModalOverlay isOpen onOpenChange={(open) => !open && onClose()} className={styles.overlay!}>
      <Modal className={styles.modal!}>
        <Dialog className={styles.dialog!} aria-label={t('dialog', { title: trailer.title })}>
          <Film trailer={trailer} photos={photos} action={action} onClose={onClose} />
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** What React draws; everything that moves on every frame is written straight to its element. */
interface Shown {
  readonly scene: number;
  readonly arrived: boolean;
  readonly photo: number;
  readonly leg: number;
  readonly ended: boolean;
  /** The words that are leaving while the last photo closes. */
  readonly leaving: boolean;
}

function Film({
  trailer,
  photos: loadPhotos,
  action,
  onClose,
}: {
  trailer: Trailer;
  photos: () => Promise<StopPhotos>;
  action: ReactNode;
  onClose: () => void;
}) {
  const t = useTranslations('trailer');
  const { stops } = trailer;
  const scenes = useMemo(() => buildScenes(stops), [stops]);
  const end = filmLength(scenes);
  const [photos, setPhotos] = useState<StopPhotos>([]);
  const [playing, setPlaying] = useState(true);
  const [shown, setShown] = useState<Shown>({
    scene: 0,
    arrived: true,
    photo: -1,
    leg: -1,
    ended: false,
    leaving: false,
  });

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const vehicle = useRef<HTMLDivElement>(null);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const time = useRef(0);
  const setup = useRef<{ screen: Screen; density: number; camera: Camera; ink: MapInk } | null>(
    null,
  );
  const land = useRef<Path2D | null>(null);
  const finished = useRef(false);
  /** The film's time when each photo had arrived: one that comes late opens its window then. */
  const readyAt = useRef<number[]>([]);

  /** Draws the moment the clock is at. */
  const draw = useCallback(() => {
    const now = setup.current;
    const context = canvas.current?.getContext('2d');
    if (!now || !context) return;
    const { screen, camera, density, ink } = now;
    const frame = frameAt(camera, scenes, time.current);
    const scene = scenes[frame.scene]!;
    const hasPhoto = frame.photo >= 0 && Boolean(photos[frame.photo]);
    const late = clamp01((time.current - (readyAt.current[frame.photo] ?? 0)) / WINDOW_OPEN);
    const open = hasPhoto ? Math.min(frame.window, frame.arrived ? easeOut(late) : 1) : 0;
    const names =
      scene.kind === 'stop'
        ? 0
        : scene.kind === 'opening'
          ? 1
          : Math.max(0, 1 - Math.max(0, scene.start + scene.travel - time.current) / 500);
    drawMap(
      context,
      screen,
      density,
      { ...frame, window: open },
      {
        stops,
        points: camera.points,
        land: land.current,
        ink,
        font: '"Instrument Sans", sans-serif',
        names,
        done: scene.kind === 'finale' && time.current - scene.start > WINDOW_CLOSE,
      },
    );

    // The photo opens like a cabin window over the pin, then fills the screen.
    const pane = picture.current;
    if (pane) {
      pane.style.visibility = open > 0 ? 'visible' : 'hidden';
      if (open > 0) {
        const x = (screen.width / 2) * (1 - open);
        const y = (screen.height / 2) * (1 - open ** 0.82);
        const round = Math.min(screen.width / 2 - x, screen.height / 2 - y) * (1 - open ** 5);
        pane.style.clipPath = `inset(${y.toFixed(1)}px ${x.toFixed(1)}px round ${round.toFixed(1)}px)`;
        const image = pane.querySelector('img');
        const since = Math.max(0, time.current - scene.start - scene.travel);
        const drift = frame.arrived ? Math.min(1, since / Math.max(1, scene.hold)) : 1;
        if (image && !lessMotion())
          image.style.transform = `scale(${(1.1 - 0.07 * drift).toFixed(4)})`;
      }
    }

    const plane = vehicle.current;
    if (plane) {
      const flying = frame.leg !== null;
      plane.style.visibility = flying ? 'visible' : 'hidden';
      if (flying) {
        const at = onArc(camera.points[frame.flown]!, camera.points[frame.flown + 1]!, frame.leg!);
        const x = screen.width / 2 + (at.x - frame.view.x) * frame.view.scale;
        const y = screen.height / 2 + (at.y - frame.view.y) * frame.view.scale;
        const lift = 1 + 0.35 * Math.sin(Math.PI * frame.leg!);
        const turn = plane.dataset.turns === 'true' ? at.heading : 0;
        plane.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${turn.toFixed(3)}rad) scale(${lift.toFixed(3)})`;
      }
    }

    scenes.forEach((item, index) => {
      const bar = bars.current[index];
      const share = (time.current - item.start) / Math.max(1, item.travel + item.hold);
      if (bar) bar.style.transform = `scaleX(${Math.min(1, Math.max(0, share)).toFixed(4)})`;
    });

    const next: Shown = {
      scene: frame.scene,
      arrived: frame.arrived,
      photo: frame.photo,
      leg: frame.leg === null ? -1 : frame.flown,
      ended: time.current >= end,
      leaving: !frame.arrived && time.current - scene.start < WINDOW_CLOSE,
    };
    setShown((current) =>
      (Object.keys(next) as (keyof Shown)[]).every((key) => current[key] === next[key])
        ? current
        : next,
    );
    if (scene.kind === 'finale' && frame.arrived && !finished.current) {
      finished.current = true;
      track('trailer_finished');
    }
  }, [scenes, stops, photos, end]);

  // The screen's size decides where the camera stands.
  useEffect(() => {
    const element = stage.current;
    const board = canvas.current;
    if (!element || !board) return;
    const measure = () => {
      const screen = { width: element.clientWidth, height: element.clientHeight };
      if (screen.width === 0 || screen.height === 0) return;
      const density = Math.min(2, window.devicePixelRatio || 1);
      board.width = Math.round(screen.width * density);
      board.height = Math.round(screen.height * density);
      const style = getComputedStyle(element);
      const ink = (name: string) => style.getPropertyValue(name).trim();
      setup.current = {
        screen,
        density,
        camera: setUpCamera(stops, screen),
        ink: {
          sea: ink('--film-sea'),
          dots: ink('--film-land'),
          line: '#ffffff',
          accent: ink('--film-accent'),
          number: ink('--film-sea'),
        },
      };
      draw();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [stops, draw]);

  useEffect(() => {
    let live = true;
    track('trailer_played');
    void loadLand().then((path) => {
      if (!live) return;
      land.current = path;
    });
    void loadPhotos()
      .catch(() => [] as StopPhotos)
      .then((found) => {
        if (!live) return;
        // Asked for now, so each one is there when its window opens. One that fails leaves the map in its place.
        found.forEach((photo, index) => {
          if (!photo) return;
          const image = new Image();
          image.src = photo.url;
          image.decode().then(
            () => {
              if (!live) return;
              readyAt.current[index] = time.current;
              setPhotos((current) =>
                found.map((item, at) => (at === index ? item : (current[at] ?? null))),
              );
            },
            () => undefined,
          );
        });
      });
    return () => {
      live = false;
    };
    // Once, when the film opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The clock. It stops with the tab (no frames) and never leaps when it comes back.
  useEffect(() => {
    if (!playing) {
      readyAt.current = [];
      draw();
      return;
    }
    let last: number | null = null;
    let request = requestAnimationFrame(function tick(at) {
      time.current += last === null ? 0 : Math.min(80, at - last);
      last = at;
      if (lessMotion()) time.current = withoutTravel(scenes, time.current);
      if (time.current >= end) {
        time.current = end;
        setPlaying(false);
      }
      draw();
      request = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(request);
  }, [playing, draw, end, scenes]);

  const go = useCallback(
    (to: number) => {
      time.current = lessMotion() ? withoutTravel(scenes, to) : to;
      // Whatever is here by now opens with its scene, wherever the person jumped to.
      readyAt.current = [];
      if (to < end) {
        // From the end there is nothing left to pause: going back plays on.
        if (shown.ended) setPlaying(true);
      }
      draw();
    },
    [draw, end, scenes, shown.ended],
  );
  const back = () => go(previousTime(scenes, time.current, lessMotion()));
  const forward = () => go(nextTime(scenes, time.current, lessMotion()));
  const toggle = () => {
    if (shown.ended) time.current = 0;
    setPlaying(shown.ended ? true : !playing);
  };

  const keys = useRef({ back, forward, toggle });
  useEffect(() => {
    keys.current = { back, forward, toggle };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowRight') keys.current.forward();
      else if (event.key === 'ArrowLeft') keys.current.back();
      else if (
        event.key === ' ' &&
        !(event.target instanceof Element && event.target.closest('button, a'))
      )
        keys.current.toggle();
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const scene = scenes[shown.scene]!;
  const photo = shown.photo >= 0 ? (photos[shown.photo] ?? null) : null;
  const wordsOf = shown.arrived
    ? shown.scene
    : shown.leaving && shown.scene > 0
      ? shown.scene - 1
      : null;
  const Vehicle = shown.leg >= 0 ? vehicleOf(stops[shown.leg], stops[shown.leg + 1]) : null;
  const overPhoto = wordsOf !== null && Boolean(photo) && scenes[wordsOf]!.kind === 'stop';

  return (
    <div ref={stage} className={styles.stage}>
      <canvas ref={canvas} className={styles.map} aria-hidden="true" />
      <div
        className={styles.mapShade}
        data-on={!overPhoto && wordsOf !== null}
        aria-hidden="true"
      />
      <div
        ref={vehicle}
        className={styles.vehicle}
        data-turns={Vehicle === null}
        aria-hidden="true"
      >
        {Vehicle ? (
          <span className={styles.disc}>
            <Vehicle size={22} strokeWidth={1.8} />
          </span>
        ) : (
          <svg viewBox="0 0 100 112" width="46" height="52">
            <path d={BRAND_PLANE} />
          </svg>
        )}
      </div>
      <div
        ref={picture}
        className={styles.picture}
        style={photo?.color ? { backgroundColor: photo.color } : undefined}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- hotlinked from its source, which sizes it (ADR-0038)
          <img key={photo.url} src={photo.url} alt="" decoding="async" />
        ) : null}
        <span className={styles.photoShade} />
      </div>

      <button type="button" className={styles.zoneBack} onClick={back} aria-label={t('back')}>
        <span>
          <ChevronLeft size={26} aria-hidden="true" />
        </span>
      </button>
      {scene.kind === 'finale' ? null : (
        <button type="button" className={styles.zoneNext} onClick={forward} aria-label={t('next')}>
          <span>
            <ChevronRight size={26} aria-hidden="true" />
          </span>
        </button>
      )}

      <div className={styles.top}>
        <div className={styles.bars} aria-hidden="true">
          {scenes.map((item, index) => (
            <span key={item.start} className={styles.bar}>
              <span
                ref={(element) => {
                  bars.current[index] = element;
                }}
              />
            </span>
          ))}
        </div>
        <div className={styles.controls}>
          <span className={styles.brand}>
            <Logomark size={26} onDark />
            {SITE_NAME}
          </span>
          <button
            type="button"
            className={styles.control}
            onClick={toggle}
            aria-label={shown.ended ? t('again') : playing ? t('pause') : t('play')}
          >
            {shown.ended ? (
              <RotateCcw size={20} aria-hidden="true" />
            ) : playing ? (
              <Pause size={18} fill="currentColor" strokeWidth={0} aria-hidden="true" />
            ) : (
              <Play size={18} fill="currentColor" strokeWidth={0} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className={styles.control}
            onClick={onClose}
            aria-label={t('close')}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={styles.words} aria-live="polite" aria-atomic="true">
        {wordsOf === null ? null : (
          <div key={wordsOf} className={styles.scene} data-on={shown.arrived}>
            <SceneWords scene={scenes[wordsOf]!} trailer={trailer}>
              {action}
              <button type="button" className={styles.again} onClick={() => go(0)}>
                <RotateCcw size={18} aria-hidden="true" />
                {t('again')}
              </button>
            </SceneWords>
          </div>
        )}
      </div>

      {photo && shown.arrived ? <Credit photo={photo} /> : null}
    </div>
  );
}

/** With reduced motion nothing flies: the clock skips every journey and lands on the open photo. */
function withoutTravel(scenes: readonly Scene[], time: number): number {
  const scene = scenes[sceneAt(scenes, time)]!;
  const settled = scene.start + scene.travel + (scene.kind === 'stop' ? WINDOW_OPEN : 0);
  return Math.max(time, settled);
}

function Credit({ photo }: { photo: PlacePhoto }) {
  const t = useTranslations('workspace');
  const name = photo.credit ?? t('photoUnknownAuthor');
  return (
    <a className={styles.credit} href={photo.pageUrl} target="_blank" rel="noopener noreferrer">
      {photo.source === 'pexels'
        ? t('photoCreditPexels', { name })
        : t('photoCreditWikimedia', { name, license: photo.license ?? t('photoFreeLicense') })}
    </a>
  );
}

/** The words of one scene. They say everything the picture does. */
export function SceneWords({
  scene,
  trailer,
  children,
  today,
}: {
  scene: Scene;
  trailer: Trailer;
  /** The finale's buttons. */
  children?: ReactNode;
  /** For tests; in the browser, the person's local date. */
  today?: string;
}) {
  const t = useTranslations('trailer');
  const locale = useLocale() as SupportedLocale;
  const { stops, startDate, startMonth, answer } = trailer;
  const sum = totals(stops);
  const day = (offset: number) =>
    formatLocalDate(addDays(toLocalDate(startDate!), offset), locale, {
      day: 'numeric',
      month: 'short',
    });

  if (scene.kind === 'opening') {
    const left = startDate ? daysUntil(startDate, today) : null;
    return (
      <>
        <h2 className={styles.title}>{trailer.title}</h2>
        <p className={styles.lead}>
          {t('sum', { nights: sum.nights, stops: stops.length })}
          {startDate
            ? `, ${t('dates', { start: day(0), end: day(sum.nights) })}`
            : startMonth
              ? `, ${formatYearMonth(startMonth, locale)}`
              : ''}
        </p>
        {left !== null && left > 0 ? (
          <p className={styles.countdown}>{t('daysLeft', { count: left })}</p>
        ) : null}
      </>
    );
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
    return (
      <>
        <p className={styles.where}>
          {[t('stopOf', { number: scene.stop + 1, total: stops.length }), country]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <h2 className={styles.title}>{stop.name}</h2>
        <p className={styles.lead}>
          {t('nights', { count: stop.nights })}
          {', '}
          {startDate
            ? from === to
              ? day(from - 1)
              : t('dates', { start: day(from - 1), end: day(to - 1) })
            : from === to
              ? t('day', { day: from })
              : t('days', { from, to })}
        </p>
        {stop.places.length > 0 ? (
          <ul className={styles.places}>
            {stop.places.slice(0, PLACES_SHOWN).map((place, index) => (
              <li key={`${place}-${index}`}>{place}</li>
            ))}
            {more > 0 ? <li>{t('more', { count: more })}</li> : null}
          </ul>
        ) : null}
      </>
    );
  }

  return (
    <>
      <h2 className={styles.title}>
        {answer?.status === 'fully-saved'
          ? t('saved')
          : answer?.status === 'saving' && answer.readyMonth
            ? t('ready', { month: formatYearMonth(answer.readyMonth, locale) })
            : trailer.title}
      </h2>
      <dl className={styles.numbers}>
        {(
          [
            ['nights', sum.nights],
            ['places', sum.places],
            ['countries', sum.countries],
            ['km', sum.km],
          ] as const
        )
          .filter(([, value]) => value > 0)
          .map(([key, value]) => (
            <div key={key}>
              <dt>{t(`total.${key}`, { count: value })}</dt>
              <dd>
                {key === 'km' ? '≈ ' : ''}
                {new Intl.NumberFormat(locale).format(value)}
              </dd>
            </div>
          ))}
      </dl>
      <div className={styles.actions}>{children}</div>
    </>
  );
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
