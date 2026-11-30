'use client';

import { useTranslations } from 'next-intl';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import styles from './workspace.module.css';

/**
 * The map's share of the space beside the sidebar (the document takes the rest), from 1100 px. The edge between
 * them drags, so a person can give the map or the itinerary more room; the CSS keeps at least 320 px for each.
 */
export const MAP_SHARE_MIN = 0.25;
export const MAP_SHARE_MAX = 0.75;
export const MAP_SHARE_DEFAULT = 0.42;
/** How far one arrow key press moves the edge (Shift moves further). */
const STEP = 0.04;
const BIG_STEP = 0.12;
const STORAGE_KEY = 'globetrot.workspace.map';
const CHANGE_EVENT = 'globetrot:workspace-map';

/** A share inside the limits, rounded to a hundredth; anything unreadable becomes the default. */
export function clampShare(value: unknown): number {
  const share = typeof value === 'number' && Number.isFinite(value) ? value : MAP_SHARE_DEFAULT;
  return Math.round(Math.min(MAP_SHARE_MAX, Math.max(MAP_SHARE_MIN, share)) * 100) / 100;
}

/**
 * What the keyboard does on the edge. The map is on the right, so the left arrow moves the edge left and the map
 * grows; Home gives the map the most room, End the least.
 */
export function shareForKey(share: number, key: string, shift: boolean): number | null {
  const step = shift ? BIG_STEP : STEP;
  if (key === 'ArrowLeft') return clampShare(share + step);
  if (key === 'ArrowRight') return clampShare(share - step);
  if (key === 'Home') return MAP_SHARE_MAX;
  if (key === 'End') return MAP_SHARE_MIN;
  return null;
}

/** The map's share for a pointer at `x`, given where the document starts and where the workspace ends. */
export function shareAt(x: number, contentLeft: number, right: number): number {
  const available = right - contentLeft;
  if (available <= 0) return MAP_SHARE_DEFAULT;
  return clampShare((right - x) / available);
}

/** The saved share, or the default; a broken or missing value never throws. */
export function readShare(raw: string | null): number {
  if (raw === null) return MAP_SHARE_DEFAULT;
  return clampShare(Number(raw));
}

/** The last value written, for a browser that blocks storage: the change still applies to this visit. */
let memory: string | null = null;

function readStored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? memory;
  } catch {
    return memory;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** The map's share, remembered on this device (the server renders the default). */
export function useMapShare(): [number, (next: number) => void] {
  const raw = useSyncExternalStore(subscribe, readStored, () => null);
  const share = useMemo(() => readShare(raw), [raw]);
  const update = useCallback((next: number) => {
    memory = String(clampShare(next));
    try {
      window.localStorage.setItem(STORAGE_KEY, memory);
    } catch {
      /* storage blocked: `memory` keeps it for this visit */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [share, update];
}

const FOLD_KEY = 'globetrot.workspace.document';
const FOLD_EVENT = 'globetrot:workspace-document';
/** The fold kept for this visit when storage is blocked. */
let foldMemory: string | null = null;

function readFold(): string | null {
  try {
    return window.localStorage.getItem(FOLD_KEY) ?? foldMemory;
  } catch {
    return foldMemory;
  }
}

function subscribeFold(onChange: () => void): () => void {
  window.addEventListener(FOLD_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(FOLD_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/**
 * Whether the page beside the map is folded away, so the map has the whole width (from 1100 px). Remembered on
 * this device; the server renders it open.
 */
export function useDocumentFolded(): [boolean, (folded: boolean) => void] {
  const raw = useSyncExternalStore(subscribeFold, readFold, () => null);
  const update = useCallback((folded: boolean) => {
    foldMemory = folded ? 'folded' : 'open';
    try {
      window.localStorage.setItem(FOLD_KEY, foldMemory);
    } catch {
      /* storage blocked: `foldMemory` keeps it for this visit */
    }
    window.dispatchEvent(new Event(FOLD_EVENT));
  }, []);
  return [raw === 'folded', update];
}

/**
 * The arrow on the map's edge that folds the page away (the map alone, beside the sidebar) and brings it back,
 * like the sidebar's own arrow.
 */
export function DocumentFoldToggle({
  folded,
  onChange,
  contentId,
}: {
  folded: boolean;
  onChange: (folded: boolean) => void;
  contentId: string;
}) {
  const t = useTranslations('workspace');
  const label = folded ? t('documentShow') : t('documentHide');
  return (
    <button
      type="button"
      className={styles.documentToggle}
      aria-expanded={!folded}
      aria-controls={contentId}
      aria-label={label}
      title={label}
      onClick={() => onChange(!folded)}
    >
      <span aria-hidden="true">{folded ? '»' : '«'}</span>
    </button>
  );
}

/**
 * The edge between the document and the map: a focusable separator that drags, steps with the arrow keys (Home
 * and End go to the limits) and goes back to the default on a double click. `contentId` names the document column,
 * whose left edge (with the workspace's right edge) gives the room the two share.
 */
export function MapSplitHandle({
  share,
  onChange,
  contentId,
  mapId,
}: {
  share: number;
  onChange: (next: number) => void;
  contentId: string;
  mapId: string;
}) {
  const t = useTranslations('workspace');
  const drag = useRef<{ contentLeft: number; right: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const content = document.getElementById(contentId);
    const workspace = content?.parentElement;
    if (!content || !workspace) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      contentLeft: content.getBoundingClientRect().left,
      right: workspace.getBoundingClientRect().right,
    };
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    onChange(shareAt(event.clientX, drag.current.contentLeft, drag.current.right));
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = shareForKey(share, event.key, event.shiftKey);
    if (next === null) return;
    event.preventDefault();
    onChange(next);
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('mapResize')}
      aria-controls={mapId}
      aria-valuemin={Math.round(MAP_SHARE_MIN * 100)}
      aria-valuemax={Math.round(MAP_SHARE_MAX * 100)}
      aria-valuenow={Math.round(share * 100)}
      aria-valuetext={t('mapResizeValue', { share: Math.round(share * 100) })}
      title={t('mapResize')}
      className={styles.mapResizer}
      data-dragging={dragging ? '' : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onChange(MAP_SHARE_DEFAULT)}
    />
  );
}
