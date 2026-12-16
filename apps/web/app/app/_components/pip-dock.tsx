'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { pipContext } from '../pip/actions';
import type { PipContextData } from '../pip/context';
import { PipView } from '../pip/pip-view';
import { PipAvatar } from './pip-avatar';
import styles from './pip-dock.module.css';

/** The event that opens the mini chat from anywhere ("Ask Pip" inside a tool), with an idea for the box. */
export const PIP_OPEN_EVENT = 'globetrot:pip-open';
export type PipIdea = 'itinerary' | 'slower' | 'places' | 'packing' | 'costs' | 'today';
const TOPIC_IDEAS: Record<string, PipIdea> = {
  board: 'slower',
  days: 'itinerary',
  today: 'today',
  budget: 'costs',
  lists: 'packing',
};

/** Opens Pip's mini chat with an idea for the screen; false when no chat is on the page (then follow the link). */
export function openPipDock(topic?: string): boolean {
  if (typeof document === 'undefined' || !document.documentElement.hasAttribute('data-pip-dock')) {
    return false;
  }
  window.dispatchEvent(new CustomEvent(PIP_OPEN_EVENT, { detail: { topic } }));
  return true;
}

/** Where the window sits once the person moved or resized it (px from the top-left of the screen). */
export type PipFrame = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

export const FRAME_MIN = { w: 320, h: 340 } as const;
const MARGIN = 8;
const STEP = 24;
const STORAGE_KEY = 'globetrot.pip.window';
/** How long the close animation runs before the window leaves the page. */
const CLOSE_MS = 180;

/** A frame kept inside the screen and above the minimum size. */
export function clampFrame(frame: PipFrame, viewport: { w: number; h: number }): PipFrame {
  const w = Math.round(Math.min(Math.max(frame.w, FRAME_MIN.w), viewport.w - 2 * MARGIN));
  const h = Math.round(Math.min(Math.max(frame.h, FRAME_MIN.h), viewport.h - 2 * MARGIN));
  const x = Math.round(Math.min(Math.max(frame.x, MARGIN), viewport.w - w - MARGIN));
  const y = Math.round(Math.min(Math.max(frame.y, MARGIN), viewport.h - h - MARGIN));
  return { x, y, w, h };
}

function readFrame(): PipFrame | null {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as PipFrame | null;
    return parsed && [parsed.x, parsed.y, parsed.w, parsed.h].every(Number.isFinite)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function saveFrame(frame: PipFrame) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(frame));
  } catch {
    /* storage blocked: the window goes back to its corner next time */
  }
}

const viewportSize = () => ({ w: window.innerWidth, h: window.innerHeight });

/** With reduced motion (the system's or the app's setting) the window closes without its zoom out. */
function reducedMotion() {
  if (document.documentElement.dataset.motion === 'reduced') return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Pip as a mini chat over the map and every trip screen: a small window that opens from Pip's button with a zoom
 * (like a Finder window), moves by its title bar (or the arrow keys on it), resizes from its corner, and remembers
 * where it was. On the full map it opens on the left, clear of the route panel. Applying a change updates the
 * screen behind at once.
 */
export function PipDock() {
  const t = useTranslations('shell.pip');
  const pathname = usePathname();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [idea, setIdea] = useState<PipIdea | null>(null);
  const [data, setData] = useState<PipContextData | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [frame, setFrame] = useState<PipFrame | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ kind: 'move' | 'resize'; x: number; y: number; start: PipFrame } | null>(
    null,
  );
  const onBoard = pathname.startsWith('/app/board');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await pipContext());
    } catch {
      setFailed(true);
    }
  }, []);

  const show = useCallback(
    (nextIdea: PipIdea | null) => {
      setIdea(nextIdea);
      setRound((value) => value + 1);
      setClosing(false);
      setOpen(true);
      const saved = readFrame();
      setFrame(saved ? clampFrame(saved, viewportSize()) : null);
      void load();
    },
    [load],
  );

  // Closed at once for assistive tech and the keyboard (the focus goes back to Pip's button); only the picture
  // finishes its zoom out.
  const close = useCallback(() => {
    setClosing(true);
    button.current?.focus();
    window.setTimeout(
      () => {
        setOpen(false);
        setClosing(false);
      },
      reducedMotion() ? 0 : CLOSE_MS,
    );
  }, []);

  // "Ask Pip" links elsewhere open this chat instead of leaving the screen.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-pip-dock', '');
    const onOpen = (event: Event) => {
      const topic = (event as CustomEvent<{ topic?: string }>).detail?.topic;
      show(topic ? (TOPIC_IDEAS[topic] ?? null) : null);
    };
    window.addEventListener(PIP_OPEN_EVENT, onOpen);
    return () => {
      root.removeAttribute('data-pip-dock');
      window.removeEventListener(PIP_OPEN_EVENT, onOpen);
    };
  }, [show]);

  // Opening moves the focus into the chat; Escape closes it.
  useEffect(() => {
    if (!open || closing) return;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closing, close]);

  // A window that no longer fits (the screen got smaller) comes back inside it.
  useEffect(() => {
    if (!frame) return;
    const onResize = () => setFrame((current) => current && clampFrame(current, viewportSize()));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [frame]);

  /** The frame the window has now: the saved one, or where its corner placement put it. */
  const currentFrame = (): PipFrame | null => {
    if (frame) return frame;
    const box = panel.current?.getBoundingClientRect();
    return box ? { x: box.left, y: box.top, w: box.width, h: box.height } : null;
  };

  const startGesture = (kind: 'move' | 'resize', event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button') && kind === 'move') return;
    const start = currentFrame();
    if (!start) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { kind, x: event.clientX, y: event.clientY, start };
  };
  const moveGesture = (event: ReactPointerEvent<HTMLElement>) => {
    const active = gesture.current;
    if (!active) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    const { start } = active;
    setFrame(
      clampFrame(
        active.kind === 'move'
          ? { ...start, x: start.x + dx, y: start.y + dy }
          : { ...start, w: start.w + dx, h: start.h + dy },
        viewportSize(),
      ),
    );
  };
  const endGesture = () => {
    if (!gesture.current) return;
    gesture.current = null;
    setFrame((current) => {
      if (current) saveFrame(current);
      return current;
    });
  };
  /** The title bar moves with the arrow keys too (Shift + arrows resize), for people without a pointer. */
  const keyMove = (event: ReactKeyboardEvent<HTMLElement>) => {
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-STEP, 0],
      ArrowRight: [STEP, 0],
      ArrowUp: [0, -STEP],
      ArrowDown: [0, STEP],
    };
    const move = delta[event.key];
    const start = currentFrame();
    if (!move || !start) return;
    event.preventDefault();
    const next = clampFrame(
      event.shiftKey
        ? { ...start, w: start.w + move[0], h: start.h + move[1] }
        : { ...start, x: start.x + move[0], y: start.y + move[1] },
      viewportSize(),
    );
    setFrame(next);
    saveFrame(next);
  };

  // Pip's own page is the full version: no chat on top of it. On the full map the route panel's "Ask Pip" opens
  // the chat, so the floating button steps aside there.
  if (pathname.startsWith('/app/pip')) return null;

  const placed: CSSProperties | undefined = frame
    ? {
        left: frame.x,
        top: frame.y,
        width: frame.w,
        height: frame.h,
        right: 'auto',
        bottom: 'auto',
      }
    : undefined;

  return (
    <>
      {open ? (
        <div
          ref={panel}
          id={panelId}
          className={styles.panel}
          data-side={onBoard ? 'left' : 'right'}
          data-placed={frame ? '' : undefined}
          data-state={closing ? 'closing' : 'open'}
          style={placed}
          role="dialog"
          aria-modal="false"
          aria-label={t('chat')}
          aria-hidden={closing || undefined}
          inert={closing}
          tabIndex={-1}
        >
          <div
            className={styles.titlebar}
            role="toolbar"
            aria-label={t('move')}
            tabIndex={0}
            onPointerDown={(event) => startGesture('move', event)}
            onPointerMove={moveGesture}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
            onKeyDown={keyMove}
            onDoubleClick={() => {
              setFrame(null);
              try {
                window.localStorage.removeItem(STORAGE_KEY);
              } catch {
                /* nothing saved */
              }
            }}
          >
            <span className={styles.grip} aria-hidden="true" />
            <button type="button" className={styles.close} onClick={close} aria-label={t('close')}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <div className={styles.body}>
            {data ? (
              <PipView
                key={`${data.trip?.id ?? 'none'}-${round}`}
                variant="dock"
                trip={data.trip}
                stops={data.stops}
                initial={data.proposals}
                idea={idea}
                credits={data.credits}
              />
            ) : failed ? (
              <p className={styles.message} role="alert">
                {t('failed')}{' '}
                <button type="button" className={styles.retry} onClick={() => void load()}>
                  {t('retry')}
                </button>
              </p>
            ) : (
              <p className={styles.message} role="status">
                {t('loading')}
              </p>
            )}
          </div>
          <span
            className={styles.resize}
            aria-hidden="true"
            onPointerDown={(event) => startGesture('resize', event)}
            onPointerMove={moveGesture}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
          />
        </div>
      ) : null}
      {onBoard && !open ? null : (
        <button
          ref={button}
          type="button"
          className={styles.fab}
          data-pip-launcher={onBoard ? undefined : ''}
          aria-expanded={open && !closing}
          aria-controls={open ? panelId : undefined}
          onClick={() => (open && !closing ? close() : show(null))}
        >
          <PipAvatar size={34} still />
          <span>{open && !closing ? t('close') : t('ask')}</span>
        </button>
      )}
    </>
  );
}
