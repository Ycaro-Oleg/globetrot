'use client';

import type { SupportedLocale } from '@globetrot/i18n';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react';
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
  namesAt,
  nextTime,
  onArc,
  previousTime,
  routeDone,
  sceneAt,
  setUpCamera,
  WINDOW_CLOSE,
  WINDOW_OPEN,
  type Camera,
  type Scene,
  type Screen,
} from './film';
import { SaveVideo } from './save-video';
import { drawMap, loadLand, type MapInk } from './trailer-map';
import styles from './trailer.module.css';
import { vehicleOf } from './vehicles';
import { creditOf, wordsOf, type Trailer } from './words';

export type StopPhotos = readonly (PlacePhoto | null)[];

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
  /** The photos are asked for once: the film shows them and the video waits for them. */
  const asked = useRef<Promise<StopPhotos> | null>(null);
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
        names: namesAt(scene, time.current),
        done: routeDone(scene, time.current),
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
    asked.current ??= loadPhotos().catch(() => [] as StopPhotos);
    void asked.current.then((found) => {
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
      // Another dialog on top (the video) has its own keys.
      const dialog = event.target instanceof Element && event.target.closest('[role="dialog"]');
      if (dialog && !dialog.contains(stage.current)) return;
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
  const speaking = shown.arrived
    ? shown.scene
    : shown.leaving && shown.scene > 0
      ? shown.scene - 1
      : null;
  const Vehicle = shown.leg >= 0 ? vehicleOf(stops[shown.leg], stops[shown.leg + 1]) : null;
  const overPhoto = speaking !== null && Boolean(photo) && scenes[speaking]!.kind === 'stop';

  return (
    <div ref={stage} className={styles.stage}>
      <canvas ref={canvas} className={styles.map} aria-hidden="true" />
      <div
        className={styles.mapShade}
        data-on={!overPhoto && speaking !== null}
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
        {speaking === null ? null : (
          <div key={speaking} className={styles.scene} data-on={shown.arrived}>
            <SceneWords scene={scenes[speaking]!} trailer={trailer}>
              {action}
              <SaveVideo
                trailer={trailer}
                photos={() => asked.current ?? Promise.resolve([])}
                ink={() => setup.current?.ink}
                still={lessMotion}
                className={styles.again}
              />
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
  return (
    <a className={styles.credit} href={photo.pageUrl} target="_blank" rel="noopener noreferrer">
      {creditOf(photo, t)}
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
  const words = wordsOf(scene, trailer, t, locale, today);
  return (
    <>
      {words.where ? <p className={styles.where}>{words.where}</p> : null}
      <h2 className={styles.title}>{words.title}</h2>
      {words.lead ? <p className={styles.lead}>{words.lead}</p> : null}
      {words.countdown ? <p className={styles.countdown}>{words.countdown}</p> : null}
      {words.places.length > 0 ? (
        <ul className={styles.places}>
          {words.places.map((place, index) => (
            <li key={`${place}-${index}`}>{place}</li>
          ))}
        </ul>
      ) : null}
      {words.numbers.length > 0 ? (
        <dl className={styles.numbers}>
          {words.numbers.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {scene.kind === 'finale' ? <div className={styles.actions}>{children}</div> : null}
    </>
  );
}
