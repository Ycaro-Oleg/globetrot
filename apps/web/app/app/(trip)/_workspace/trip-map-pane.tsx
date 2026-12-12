'use client';

import { Maximize2, Scan, Plus, Minus } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { KIT_TABS, type KitTab, type RouteStop } from '../../board/board-route';
import { MapCanvas, type BoardMapController, type MapStop } from '../../board/map-canvas';
import { kitCounts } from '../../board/pin-card';
import boardStyles from '../../board/world-map.module.css';
import styles from './workspace.module.css';

const API_KEY = process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY ?? '';
const NONE: readonly never[] = [];
const PANE_INSET = { top: 60, right: 24, bottom: 56, left: 20 };
/** How close the map comes when it follows the day being read: a city and its surroundings. */
const DAY_ZOOM = 7;

/**
 * The trip's map beside its document (from 1100 px): the stops and the routes between them, following the day
 * being read. It only looks and points; adding stops, nights and legs happens on the full map ("Expand map"). The
 * document never depends on it: every stop and day is in the list too.
 */
export function TripMapPane({
  id,
  handle = null,
  stops,
  focusStopId,
  request,
  selectedId,
  onSelect,
}: {
  /** The region's id, which the edge between the document and the map controls. */
  id?: string;
  /** The draggable edge on the map's side next to the document. */
  handle?: ReactNode;
  stops: readonly RouteStop[];
  /** The stop of the day being read; the map flies there when it changes. */
  focusStopId: string | null;
  request: { id: string } | null;
  selectedId: string | null;
  onSelect: (stopId: string) => void;
}) {
  const t = useTranslations('mapBoard');
  const tw = useTranslations('workspace');
  const locale = useLocale();
  const controller = useRef<BoardMapController | null>(null);

  const mapStops: MapStop[] = useMemo(
    () => stops.map((stop) => ({ ...stop, label: stop.name, counts: kitCounts(stop) })),
    [stops],
  );
  const petalNames = useMemo(
    () =>
      Object.fromEntries(KIT_TABS.map((tab) => [tab, t(`card.tabs.${tab}`)])) as Record<
        KitTab,
        string
      >,
    [t],
  );

  // Opened straight on a day (`#day-6`), the day is known before MapLibre is ready: the move waits for the map's
  // first fit, so that fit does not undo it.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const stop = stops.find((candidate) => candidate.id === focusStopId);
    if (stop) controller.current?.flyTo(stop.longitude, stop.latitude, DAY_ZOOM);
  }, [ready, focusStopId, stops]);

  // An explicit request can recenter the same stop again after a manual pan.
  useEffect(() => {
    if (!ready || !request) return;
    const stop = stops.find((candidate) => candidate.id === request.id);
    if (stop) controller.current?.flyTo(stop.longitude, stop.latitude, 11);
  }, [ready, request, stops]);

  // A click into the map hands it the wheel (scroll zooms); a click anywhere else gives it back to the document.
  const pane = useRef<HTMLDivElement>(null);
  const [wheel, setWheel] = useState(false);
  useEffect(() => {
    if (!wheel) return;
    const onDown = (event: PointerEvent) => {
      if (!pane.current?.contains(event.target as Node)) setWheel(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWheel(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [wheel]);

  return (
    <div
      ref={pane}
      id={id}
      className={`${boardStyles.stage} ${styles.mapPane}`}
      data-wheel={wheel ? '' : undefined}
      role="region"
      aria-label={tw('mapRegion')}
      onPointerDown={(event) => {
        // The edge between the document and the map, and the buttons over the map (fold the page, expand the
        // map), are not the map; its pins are.
        const target = event.target as HTMLElement;
        if (target.closest('[role="separator"]')) return;
        if (target.closest('button, a') && !target.closest('.maplibregl-map')) return;
        setWheel(true);
      }}
    >
      {handle}
      {wheel ? (
        <p className={styles.wheelHint} role="status">
          {tw('wheelOn')}
        </p>
      ) : null}
      <MapCanvas
        stops={mapStops}
        pencilled={NONE}
        pencilledSpots={NONE}
        home={null}
        selectedId={selectedId}
        styleName="atlas"
        locale={locale}
        tool="select"
        visitedCountries={NONE}
        inset={PANE_INSET}
        phone={false}
        apiKey={API_KEY}
        // The document scrolls beside the map: the wheel scrolls it, Ctrl + wheel zooms the map, until the
        // person clicks into the map; then the plain wheel zooms.
        cooperative={{ windows: t('coopWindows'), mac: t('coopMac'), mobile: t('coopMobile') }}
        wheelZoom={wheel}
        controllerRef={controller}
        text={{
          map: t('mapLabel'),
          loading: t('mapLoading'),
          error: t('mapError'),
          petal: petalNames,
          stop: (name, index) => t('stopAria', { place: name, index }),
          tip: (name) => t('pinTip', { place: name }),
          spot: (name, kind, place) =>
            t('spotAria', { name, kind: t(`card.kinds.${kind}`), place }),
          items: (count) => t('pinItems', { count }),
          pencilled: (name) => t('pip.pencilled', { name }),
          home: (name) => t('home', { name }),
          cluster: (names) =>
            t('clusterAria', {
              count: names.length,
              names: new Intl.ListFormat(locale, { type: 'conjunction' }).format(names),
            }),
        }}
        onSelect={onSelect}
        onOpenCard={(stopId) => onSelect(stopId)}
        onOpenSpot={(stopId) => onSelect(stopId)}
        onPin={() => undefined}
        onZoom={() => undefined}
        onMove={() => undefined}
        onReady={() => setReady(true)}
      />
      <div className={styles.mapTools} role="group" aria-label={t('zoomGroup')}>
        <button
          type="button"
          aria-label={t('zoomIn')}
          title={t('zoomIn')}
          onClick={() => controller.current?.zoomBy(1)}
        >
          <Plus size={19} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t('zoomOut')}
          title={t('zoomOut')}
          onClick={() => controller.current?.zoomBy(-1)}
        >
          <Minus size={19} aria-hidden="true" />
        </button>
        {stops.length > 0 ? (
          <button
            type="button"
            aria-label={tw('fit')}
            title={tw('fit')}
            onClick={() => controller.current?.fitStops(true)}
          >
            <Scan size={19} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <Link href="/app/board" className={styles.expand}>
        <Maximize2 size={16} aria-hidden="true" /> {tw('expandMap')}
      </Link>
    </div>
  );
}
