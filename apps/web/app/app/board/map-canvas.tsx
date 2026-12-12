'use client';
import 'maplibre-gl/dist/maplibre-gl.css';

import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
  Marker as MapLibreMarker,
} from 'maplibre-gl';
import {
  arcBetween,
  distanceKm,
  partialLine,
  type KitTab,
  type RouteStop,
  type SpotKind,
} from './board-route';
import type { DrawnConnectionKind } from './board-connections';
import { PIN, relabel, restyle, styleCountries, type MapStyleName } from './map-styles';
import { crosshairPosition, nearbySymbol, wrapLongitude } from './pin-position';
import styles from './world-map.module.css';
import { fitPadding } from './fit-padding';
import { legIconMarkup } from './leg-icon';
import { CLUSTER_MAX_ZOOM, clusterPins, clusterZoomGain, spreadOffsets } from './pin-clusters';
import { spotIconMarkup } from './spot-icon';

export type Inset = { top: number; right: number; bottom: number; left: number };
export type NearbyPlace = { name: string; kind: string; longitude: number; latitude: number };

/** What the board can ask of the map once it is ready. */
export type BoardMapController = {
  flyTo(longitude: number, latitude: number, zoom?: number): void;
  fitStops(animate: boolean): void;
  fitWorld(): void;
  /** Frames a few places (a city's spots), never closer than street level, clear of `left` px on the left. */
  fitPoints(points: [number, number][], left?: number): void;
  zoomBy(delta: 1 | -1): void;
  atCrosshair(target: DOMRect): { longitude: number; latitude: number } | null;
  /** Screen position of a place inside the map box, or null when the map is not ready. */
  project(longitude: number, latitude: number): { x: number; y: number } | null;
  /** Named points of interest drawn near a stop (from the tiles already on screen). */
  nearby(longitude: number, latitude: number, locale: string): NearbyPlace[];
  zoom(): number;
  /** Calls back once the map has stopped moving and drawn every tile. */
  onceIdle(callback: () => void): void;
};

/** A stop as the map draws it: its name already in the reader's language, and the counts on its petals. */
export type MapStop = RouteStop & { label: string; counts: Record<KitTab, string> };

/** A line the person drew between two stops (by their ids), and how much it bows so lines stay apart. */
export type MapConnection = {
  kind: DrawnConnectionKind;
  from: string;
  to: string;
  mode: RouteStop['legMode'];
  label: string;
  bow: number;
};
const NO_CONNECTIONS: readonly MapConnection[] = [];

type Props = {
  stops: MapStop[];
  /** Spots Pip offers for a stop's card, drawn dashed and see-through until the person keeps them. */
  pencilledSpots: readonly { name: string; kind: SpotKind; latitude: number; longitude: number }[];
  /** Pip's suggested stops, drawn dashed and see-through until the person applies them. */
  pencilled: readonly { name: string; latitude: number; longitude: number; nights: number }[];
  /** Where the person's trips start (their home city from the city list), drawn as a house and a dashed leg. */
  home: { name: string; latitude: number; longitude: number } | null;
  /**
   * Connections the person drew (ADR-0041): a plan B dashed, a free link dotted, each with a small badge. The route
   * panel lists them in words, so the lines and badges are decoration.
   */
  connections?: readonly MapConnection[];
  selectedId: string | null;
  styleName: MapStyleName;
  locale: string;
  tool: 'select' | 'pin';
  visitedCountries: readonly string[];
  /** Room the floating panels take over the map, so fits and labels avoid them. */
  inset: Inset;
  phone: boolean;
  apiKey: string;
  /**
   * On a page that scrolls (the landing's live demo) the map only zooms with Ctrl or two fingers, so scrolling
   * the page over it still scrolls the page; the texts are the hint MapLibre shows.
   */
  cooperative?: { windows: string; mac: string; mobile: string } | null;
  /** With `cooperative`: true hands the plain wheel to the map (the person clicked into it). */
  wheelZoom?: boolean;
  text: {
    map: string;
    loading: string;
    error: string;
    petal: Record<KitTab, string>;
    stop: (name: string, index: number) => string;
    /** The hint over a pin on hover or focus: "Tap to plan Hakone". */
    tip: (name: string) => string;
    /** How many things a stop holds, for the pin's name: "5 things". */
    items: (count: number) => string;
    /** A mini-pin's name: "Lake Ashi, sight, in Hakone". */
    spot: (name: string, kind: SpotKind, place: string) => string;
    pencilled: (name: string) => string;
    home: (name: string) => string;
    /** A cluster of pins that overlap, for its button: "4 stops here: A, B, C and D. Zoom in to tell them apart." */
    cluster: (names: readonly string[]) => string;
    /** A connection's kind, on its badge when it has no label: "Plan B", "Link". */
    connection?: (kind: DrawnConnectionKind) => string;
  };
  controllerRef: MutableRefObject<BoardMapController | null>;
  onSelect: (id: string) => void;
  onOpenCard: (id: string, tab: KitTab | null) => void;
  /** A mini-pin was tapped: open its stop's card on that spot. */
  onOpenSpot: (stopId: string, index: number) => void;
  onPin: (longitude: number, latitude: number, name: string | null) => void;
  /** With the Select tool and the map zoomed out: a click on a country, by its ISO code. */
  onCountryClick?: ((iso: string) => void) | undefined;
  onZoom: (zoom: number) => void;
  onMove: () => void;
  /** The map has loaded and made its first fit: a move asked for now is not undone by it. */
  onReady?: () => void;
};

type PinMarker = {
  marker: MapLibreMarker;
  el: HTMLDivElement;
  drop: HTMLSpanElement;
  head: HTMLSpanElement;
  num: HTMLSpanElement;
  ring: HTMLSpanElement;
  label: HTMLSpanElement;
  button: HTMLButtonElement;
  /** How many things the stop holds (photos, spots, notes, to-dos), on the pin's head. */
  tip: HTMLSpanElement;
  hideTimer?: number;
  name: string;
};

/** Pins that overlap, drawn as one marker with their count (see pin-clusters.ts). */
type ClusterMarker = {
  marker: MapLibreMarker;
  el: HTMLDivElement;
  count: HTMLSpanElement;
  label: HTMLSpanElement;
  button: HTMLButtonElement;
  /** The lines from the cluster's point to each pin while they are fanned out. */
  spokes: SVGSVGElement;
  ids: readonly string[];
};

const SVG_NS = 'http://www.w3.org/2000/svg';

const DRAW_MS = 1100;
/** Countries are picked by a click only while the map shows them whole; closer in, a click is about the city. */
const COUNTRY_CLICK_MAX_ZOOM = 6;
const COMET_MS = 2800;

/** Whether two boxes on screen overlap, or come closer than `gapX` across / `gapY` down. */
function overlaps(a: DOMRect, b: DOMRect, gapX = 0, gapY = 0): boolean {
  return (
    a.left < b.right + gapX &&
    a.right > b.left - gapX &&
    a.top < b.bottom + gapY &&
    a.bottom > b.top - gapY
  );
}

function reducedMotion() {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.dataset.motion === 'reduced') return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** The moving cyan "comet": a gradient over the line's progress, its head at `p` (0..1 of the loop). */
function cometGradient(p: number) {
  const [r, g, b] = PIN.comet;
  const head = p * 1.5 - 0.25;
  const tail = head - 0.32;
  const alpha = (x: number) => (x >= tail && x <= head ? ((x - tail) / (head - tail)) ** 2.2 : 0);
  let stops = [
    0,
    tail,
    tail + (head - tail) * 0.5,
    tail + (head - tail) * 0.8,
    head,
    head + 0.004,
    1,
  ]
    .filter((x) => x >= 0 && x <= 1)
    .sort((a, c) => a - c);
  stops = stops.filter((x, i) => i === 0 || x - stops[i - 1]! > 1e-4);
  const expression: unknown[] = ['interpolate', ['linear'], ['line-progress']];
  for (const x of stops) expression.push(x, `rgba(${r},${g},${b},${alpha(x).toFixed(3)})`);
  if (stops.length < 2) expression.push(1, `rgba(${r},${g},${b},0)`);
  return expression;
}

export function MapCanvas(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerClass = useRef<typeof MapLibreMarker | null>(null);
  const pins = useRef(new Map<string, PinMarker>());
  const clusterMarks = useRef(new Map<string, ClusterMarker>());
  /** The cluster fanned out right now (its key), until the map moves or is clicked. */
  const spread = useRef<string | null>(null);
  const legBadges = useRef<MapLibreMarker[]>([]);
  /** The stops at each end of each leg badge, in the same order, so a badge inside a cluster can hide. */
  const legBadgeEnds = useRef<[string, string][]>([]);
  /** The badges of the connections the person drew, and the stops at their ends (hidden like leg badges). */
  const connectionBadges = useRef<MapLibreMarker[]>([]);
  const connectionBadgeEnds = useRef<[string, string][]>([]);
  const spotMarks = useRef<MapLibreMarker[]>([]);
  /** Room a docked card takes on the left, for the next fit only. */
  const extraLeft = useRef(0);
  const pencilMarks = useRef<MapLibreMarker[]>([]);
  const homeMark = useRef<MapLibreMarker | null>(null);
  const segments = useRef(
    new Map<string, { coords: [number, number][]; born: number; mode: string }>(),
  );
  const routeDirty = useRef(false);
  const poiLayers = useRef<string[]>([]);
  const firstSync = useRef(true);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const { apiKey } = props;

  /** A marker for pins that overlap: their count, the first one's name and how many more, one button. */
  const makeCluster = (key: string, ids: readonly string[]): ClusterMarker => {
    const Marker = markerClass.current!;
    const el = document.createElement('div');
    el.className = styles.cluster ?? '';
    const spokes = document.createElementNS(SVG_NS, 'svg');
    spokes.setAttribute('class', styles.clusterSpokes ?? '');
    spokes.setAttribute('aria-hidden', 'true');
    const bubble = document.createElement('span');
    bubble.className = styles.clusterBubble ?? '';
    const count = document.createElement('span');
    count.className = styles.clusterCount ?? '';
    bubble.append(count);
    const label = document.createElement('span');
    label.className = styles.clusterLabel ?? '';
    label.setAttribute('aria-hidden', 'true');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = styles.clusterButton ?? '';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      expandCluster(key);
    });
    el.append(spokes, bubble, label, button);
    const marker = new Marker({ subpixelPositioning: true, element: el, anchor: 'center' })
      .setLngLat([0, 0])
      .addTo(mapRef.current!);
    return { marker, el, count, label, button, spokes, ids };
  };

  /**
   * Groups the pins that would overlap at this zoom (pin-clusters.ts): each group shows as one marker with its
   * count and its pins hide, or, while it is fanned out, its pins stand round its point on thin lines. A leg badge
   * whose two stops are in one group hides too. Runs on every zoom and move, before the labels.
   */
  const updateClusters = () => {
    const map = mapRef.current;
    if (!map || !markerClass.current) return;
    const { stops, selectedId, text } = latest.current;
    const byId = new Map(stops.map((stop) => [stop.id, stop]));
    const screen = stops.map((stop) => {
      const point = map.project([stop.longitude, stop.latitude]);
      return { id: stop.id, x: point.x, y: point.y };
    });
    const at = new Map(screen.map((point) => [point.id, point]));
    const groups = clusterPins(screen).filter((group) => group.ids.length > 1);
    const owner = new Map<string, string>();
    const offsets = new Map<string, [number, number]>();
    const keep = new Set<string>();
    for (const group of groups) {
      const key = group.ids.join('|');
      keep.add(key);
      let mark = clusterMarks.current.get(key);
      if (!mark) {
        mark = makeCluster(key, group.ids);
        clusterMarks.current.set(key, mark);
      }
      const names = group.ids.map((id) => byId.get(id)?.label ?? '');
      const fanned = spread.current === key;
      mark.marker.setLngLat(map.unproject([group.x, group.y]));
      mark.count.textContent = String(group.ids.length);
      mark.label.textContent = `${names[0]} +${group.ids.length - 1}`;
      mark.button.setAttribute('aria-label', text.cluster(names));
      mark.button.setAttribute('aria-expanded', String(fanned));
      if (selectedId && group.ids.includes(selectedId)) mark.el.dataset.selected = 'true';
      else delete mark.el.dataset.selected;
      if (fanned) mark.el.dataset.spread = 'true';
      else delete mark.el.dataset.spread;
      mark.el.style.zIndex = fanned ? '5' : mark.el.dataset.selected ? '4' : '2';
      const ring = spreadOffsets(group.ids.length);
      const lines: string[] = [];
      group.ids.forEach((id, index) => {
        owner.set(id, key);
        if (!fanned) return;
        const [dx, dy] = ring[index]!;
        const point = at.get(id)!;
        // Each pin's tip on the circle round the cluster's point, wherever its own place is.
        offsets.set(id, [group.x + dx - point.x, group.y + dy - point.y]);
        lines.push(`<line x1="0" y1="0" x2="${dx}" y2="${dy}" />`);
      });
      mark.spokes.innerHTML = lines.join('');
    }
    for (const [key, mark] of clusterMarks.current) {
      if (keep.has(key)) continue;
      mark.marker.remove();
      clusterMarks.current.delete(key);
    }
    if (spread.current && !keep.has(spread.current)) spread.current = null;
    for (const [id, pin] of pins.current) {
      const offset = offsets.get(id);
      const hidden = owner.has(id) && !offset;
      pin.el.style.display = hidden ? 'none' : '';
      pin.marker.setOffset(offset ?? [0, 0]);
      if (offset) pin.el.dataset.fanned = 'true';
      else delete pin.el.dataset.fanned;
      pin.el.style.zIndex = offset ? '6' : id === selectedId ? '3' : '1';
    }
    // A leg badge is decoration (the route list says the same in words): it hides when both its stops are in one
    // cluster, or when it would sit on a pin or a cluster, which far out is where it lands.
    const markers = markerBoxes();
    const hideBadges = (badges: MapLibreMarker[], ends: [string, string][]) =>
      badges.forEach((badge, index) => {
        const el = badge.getElement();
        const [from, to] = ends[index] ?? [];
        const inside = from !== undefined && owner.has(from) && owner.get(from) === owner.get(to!);
        el.style.display = inside ? 'none' : '';
        if (inside) return;
        const box = el.getBoundingClientRect();
        if (markers.some((marker) => overlaps(box, marker.box, 2, 2))) el.style.display = 'none';
      });
    hideBadges(legBadges.current, legBadgeEnds.current);
    // A connection's badge too: the route panel lists every connection in words.
    hideBadges(connectionBadges.current, connectionBadgeEnds.current);
  };

  /** Where each pin and folded cluster on show sits on screen: labels and leg badges keep off them. */
  const markerBoxes = () => {
    const boxes: { el: HTMLElement; box: DOMRect }[] = [];
    for (const pin of pins.current.values()) {
      if (pin.el.style.display !== 'none') {
        boxes.push({ el: pin.el, box: pin.el.getBoundingClientRect() });
      }
    }
    for (const mark of clusterMarks.current.values()) {
      if (!mark.el.dataset.spread)
        boxes.push({ el: mark.el, box: mark.el.getBoundingClientRect() });
    }
    return boxes;
  };

  /**
   * A click on a cluster: zoom in just enough for its pins to part (clear of the panels), or, when zooming cannot
   * (they share a spot, or the map is already close), fan them out round its point. A second click folds them back.
   */
  const expandCluster = (key: string) => {
    const map = mapRef.current;
    const mark = clusterMarks.current.get(key);
    if (!map || !mark) return;
    if (spread.current === key) {
      spread.current = null;
      updateLabels();
      return;
    }
    const members = mark.ids
      .map((id) => latest.current.stops.find((stop) => stop.id === id))
      .filter((stop): stop is MapStop => stop !== undefined);
    const room = padding();
    const container = map.getContainer();
    const gain = clusterZoomGain(
      members.map((stop) => map.project([stop.longitude, stop.latitude])),
      {
        width: Math.max(1, container.clientWidth - room.left - room.right),
        height: Math.max(1, container.clientHeight - room.top - room.bottom),
      },
      map.getZoom(),
    );
    if (gain > 0) {
      const lngs = members.map((stop) => stop.longitude);
      const lats = members.map((stop) => stop.latitude);
      fit(
        map,
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { maxZoom: CLUSTER_MAX_ZOOM, duration: reducedMotion() ? 0 : 700 },
      );
      return;
    }
    spread.current = key;
    updateLabels();
  };

  // Labels: shown from z4 (always for the selected stop and for pins fanned out of a cluster). One that would
  // slide under the panel or cover another marker tries the left, above and below. It hides if those are
  // taken too: a name over a pin would keep that pin from a click. The selected stop wins, then clusters, then pins.
  const updateLabels = () => {
    const map = mapRef.current;
    if (!map || !host.current) return;
    updateClusters();
    const { selectedId, inset } = latest.current;
    const zoom = map.getZoom();
    const bounds = host.current.getBoundingClientRect();
    const boxes: DOMRect[] = [];
    const markers = markerBoxes();
    type Entry = {
      label: HTMLSpanElement;
      /** The pin or cluster the label belongs to, which it may touch. */
      owner: HTMLElement;
      rank: number;
      always: boolean;
      far: boolean;
      gap: string;
    };
    const entries: Entry[] = [];
    for (const [id, pin] of pins.current) {
      if (pin.el.style.display === 'none') continue;
      const fanned = pin.el.dataset.fanned === 'true';
      const selected = id === selectedId;
      entries.push({
        label: pin.label,
        owner: pin.el,
        rank: selected ? 0 : fanned ? 1 : 3,
        always: selected || fanned,
        far: true,
        gap: '38px',
      });
    }
    for (const mark of clusterMarks.current.values()) {
      if (mark.el.dataset.spread) {
        mark.label.style.display = 'none';
        continue;
      }
      // A cluster's name shows at every zoom: far out is where clusters are.
      entries.push({
        label: mark.label,
        owner: mark.el,
        rank: mark.el.dataset.selected ? 0 : 2,
        always: false,
        far: false,
        gap: '24px',
      });
    }
    entries.sort((a, b) => a.rank - b.rank);
    for (const entry of entries) {
      const { label } = entry;
      if (entry.far && zoom < 4 && !entry.always) {
        label.style.display = 'none';
        continue;
      }
      const free = (box: DOMRect) =>
        box.left >= bounds.left + inset.left &&
        box.right <= bounds.right - inset.right &&
        box.top >= bounds.top + inset.top &&
        box.bottom <= bounds.bottom - inset.bottom &&
        !boxes.some((other) => overlaps(box, other, 4, 2)) &&
        !markers.some((marker) => marker.el !== entry.owner && overlaps(box, marker.box));
      label.style.display = 'block';
      const sides = [
        [entry.gap, 'auto', '4px', 'none'],
        ['auto', entry.gap, '4px', 'none'],
        ['50%', 'auto', '-34px', 'translateX(-50%)'],
        ['50%', 'auto', 'calc(100% + 8px)', 'translateX(-50%)'],
      ] as const;
      let box: DOMRect | undefined;
      for (const [left, right, top, transform] of sides) {
        Object.assign(label.style, { left, right, top, transform });
        const position = label.getBoundingClientRect();
        if (free(position)) {
          box = position;
          break;
        }
      }
      if (!box) {
        label.style.display = 'none';
        continue;
      }
      boxes.push(box);
    }
    // Place names win over distance and connection badges, which also appear in the route list.
    for (const marker of [...legBadges.current, ...connectionBadges.current]) {
      const el = marker.getElement();
      if (el.style.display === 'none') continue;
      const rect = el.getBoundingClientRect();
      if (boxes.some((box) => overlaps(box, rect, 4, 3))) el.style.display = 'none';
      else boxes.push(rect);
    }
  };

  // Hover or focus lifts the pin and shows what a tap does; the contents live in the card, not around the pin.
  const showTip = (pin: PinMarker) => {
    pin.el.dataset.hover = 'true';
    pin.el.style.zIndex = '5';
  };
  const hideTip = (pin: PinMarker, id: string) => {
    delete pin.el.dataset.hover;
    pin.el.style.zIndex = pin.el.dataset.fanned
      ? '6'
      : latest.current.selectedId === id
        ? '3'
        : '1';
  };

  const makePin = (stop: MapStop): PinMarker => {
    const Marker = markerClass.current!;
    const el = document.createElement('div');
    el.className = styles.pin ?? '';
    el.setAttribute('role', 'group');
    const drop = document.createElement('span');
    drop.className = styles.pinDrop ?? '';
    const head = document.createElement('span');
    head.className = styles.pinHead ?? '';
    const num = document.createElement('span');
    num.className = styles.pinNum ?? '';
    head.append(num);
    drop.append(head);
    const ground = document.createElement('span');
    ground.className = styles.pinGround ?? '';
    const ring = document.createElement('span');
    ring.className = styles.pinRing ?? '';
    const label = document.createElement('span');
    label.className = styles.pinLabel ?? '';
    label.setAttribute('aria-hidden', 'true');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = styles.pinButton ?? '';
    const tip = document.createElement('span');
    tip.className = styles.pinTip ?? '';
    tip.setAttribute('aria-hidden', 'true');
    const pin: PinMarker = {
      marker: null as unknown as MapLibreMarker,
      el,
      drop,
      head,
      num,
      ring,
      label,
      button,
      tip,
      name: stop.label,
    };
    el.append(ground, ring, drop, label, tip, button);
    const show = () => {
      window.clearTimeout(pin.hideTimer);
      if (!latest.current.phone) showTip(pin);
    };
    const hide = () => {
      window.clearTimeout(pin.hideTimer);
      pin.hideTimer = window.setTimeout(() => hideTip(pin, stop.id), 120);
    };
    el.addEventListener('mouseenter', show);
    el.addEventListener('mouseleave', hide);
    el.addEventListener('focusin', show);
    el.addEventListener('focusout', hide);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      latest.current.onOpenCard(stop.id, null);
    });
    pin.marker = new Marker({ subpixelPositioning: true, element: el, anchor: 'bottom' })
      .setLngLat([stop.longitude, stop.latitude])
      .addTo(mapRef.current!);
    return pin;
  };

  const dropIn = (pin: PinMarker, delay: number) => {
    if (reducedMotion() || !pin.drop.animate) return;
    pin.drop.animate(
      [
        { transform: 'translateY(-80px) scale(.9)', opacity: 0 },
        { transform: 'translateY(0) scale(1,1)', opacity: 1, offset: 0.62 },
        { transform: 'translateY(0) scale(1.08,.9)', offset: 0.74 },
        { transform: 'translateY(-7px) scale(.98,1.03)', offset: 0.86 },
        { transform: 'translateY(0) scale(1)' },
      ],
      { duration: 820, delay, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'backwards' },
    );
    pin.ring.animate(
      [
        { transform: 'scale(.4)', opacity: 0.95 },
        { transform: 'scale(4.2)', opacity: 0 },
      ],
      { duration: 760, delay: delay + 500, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
  };

  const syncPins = () => {
    const map = mapRef.current;
    if (!map || !markerClass.current) return;
    const { stops, selectedId, text } = latest.current;
    const initial = firstSync.current;
    firstSync.current = false;
    const ids = new Set(stops.map((stop) => stop.id));
    for (const [id, pin] of pins.current) {
      if (!ids.has(id)) {
        pin.marker.remove();
        pins.current.delete(id);
      }
    }
    stops.forEach((stop, index) => {
      let pin = pins.current.get(stop.id);
      if (!pin) {
        pin = makePin(stop);
        pins.current.set(stop.id, pin);
        dropIn(pin, initial ? 300 + index * 160 : 0);
      }
      const selected = stop.id === selectedId;
      pin.name = stop.label;
      pin.head.dataset.state = selected ? 'selected' : stop.visited ? 'visited' : 'planned';
      pin.num.textContent = stop.visited && !selected ? '✓' : String(index + 1);
      const total =
        stop.photos.length + stop.spots.length + stop.todos.length + (stop.note.trim() ? 1 : 0);
      // One number on the pin (its place in the route); what it holds rides with the name.
      const count = document.createElement('span');
      count.className = styles.pinLabelCount ?? '';
      count.textContent = String(total);
      pin.label.replaceChildren(stop.label, ...(total > 0 ? [count] : []));
      pin.button.setAttribute(
        'aria-label',
        total > 0
          ? `${text.stop(stop.label, index + 1)} · ${text.items(total)}`
          : text.stop(stop.label, index + 1),
      );
      pin.button.setAttribute('aria-pressed', String(selected));
      pin.el.setAttribute('aria-label', stop.label);
      pin.el.style.zIndex = selected ? '3' : '1';
      pin.tip.textContent = text.tip(stop.label);
      pin.marker.setLngLat([stop.longitude, stop.latitude]);
    });
    updateLabels();
  };

  const rebuildRoute = (initial: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    const { stops } = latest.current;
    const now = performance.now();
    const reduced = reducedMotion();
    const previous = segments.current;
    const next = new Map<string, { coords: [number, number][]; born: number; mode: string }>();
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i]!;
      const b = stops[i + 1]!;
      const key = `${a.id}>${b.id}`;
      const old = previous.get(key);
      next.set(key, {
        coords: arcBetween(a, b, 120),
        born: reduced ? now - 2 * DRAW_MS : (old?.born ?? now + (initial ? 900 + i * 420 : 150)),
        mode: a.legMode ?? 'none',
      });
    }
    segments.current = next;
    routeDirty.current = true;
    // Mode badges at the middle of each leg (decoration: the route list says the same in words).
    const Marker = markerClass.current;
    legBadges.current.forEach((marker) => marker.remove());
    legBadges.current = [];
    legBadgeEnds.current = [];
    if (!Marker) return;
    stops.slice(0, -1).forEach((stop, i) => {
      if (!stop.legMode) return;
      const arc = next.get(`${stop.id}>${stops[i + 1]!.id}`)!.coords;
      const badge = document.createElement('span');
      badge.className = styles.legBadge ?? '';
      badge.setAttribute('aria-hidden', 'true');
      // The mode and the straight-line distance, where the leg is (the route list says it in words).
      const km = new Intl.NumberFormat(latest.current.locale, {
        style: 'unit',
        unit: 'kilometer',
        maximumFractionDigits: 0,
      }).format(distanceKm(stop, stops[i + 1]!));
      const icon = document.createElement('span');
      icon.className = styles.legIcon ?? '';
      icon.innerHTML = legIconMarkup(stop.legMode);
      const distance = document.createElement('span');
      distance.className = styles.legDistance ?? '';
      distance.textContent = km;
      badge.append(icon, distance);
      legBadges.current.push(
        new Marker({ subpixelPositioning: true, element: badge })
          .setLngLat(arc[Math.floor(arc.length / 2)]!)
          .addTo(map),
      );
      legBadgeEnds.current.push([stop.id, stops[i + 1]!.id]);
    });
  };

  /**
   * The connections the person drew, under the route: a plan B as a violet dash, a free link as an ink dotted line,
   * each bowing its own way, with a badge (the way of travel and the label, or the kind) at its middle.
   */
  const updateConnections = () => {
    const map = mapRef.current;
    const Marker = markerClass.current;
    connectionBadges.current.forEach((marker) => marker.remove());
    connectionBadges.current = [];
    connectionBadgeEnds.current = [];
    if (!map || !Marker) return;
    const { stops, connections = NO_CONNECTIONS, text } = latest.current;
    const byId = new Map(stops.map((stop) => [stop.id, stop]));
    const features: {
      type: 'Feature';
      properties: { kind: string };
      geometry: { type: 'LineString'; coordinates: [number, number][] };
    }[] = [];
    for (const connection of connections) {
      const a = byId.get(connection.from);
      const b = byId.get(connection.to);
      if (!a || !b || a === b) continue;
      const coordinates = arcBetween(a, b, 96, connection.bow);
      features.push({
        type: 'Feature',
        properties: { kind: connection.kind },
        geometry: { type: 'LineString', coordinates },
      });
      const badge = document.createElement('span');
      badge.className = styles.connectionBadge ?? '';
      badge.dataset.kind = connection.kind;
      badge.setAttribute('aria-hidden', 'true');
      if (connection.mode) {
        const icon = document.createElement('span');
        icon.className = styles.legIcon ?? '';
        icon.innerHTML = legIconMarkup(connection.mode);
        badge.append(icon);
      }
      const words = document.createElement('span');
      words.textContent = connection.label || text.connection?.(connection.kind) || '';
      badge.append(words);
      connectionBadges.current.push(
        new Marker({ subpixelPositioning: true, element: badge })
          .setLngLat(coordinates[Math.floor(coordinates.length / 2)]!)
          .addTo(map),
      );
      connectionBadgeEnds.current.push([connection.from, connection.to]);
    }
    const data = { type: 'FeatureCollection' as const, features };
    const source = map.getSource('gt-connections') as GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      return;
    }
    map.addSource('gt-connections', { type: 'geojson', data });
    const below = map.getLayer('gt-route-casing') ? 'gt-route-casing' : undefined;
    const width = ['interpolate', ['linear'], ['zoom'], 1, 1.6, 6, 2.6, 13, 3.6] as never;
    map.addLayer(
      {
        id: 'gt-connections-casing',
        type: 'line',
        source: 'gt-connections',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#F8F9FA',
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 3.6, 6, 5, 13, 7] as never,
          'line-opacity': 0.85,
        },
      },
      below,
    );
    map.addLayer(
      {
        id: 'gt-connections-alternate',
        type: 'line',
        source: 'gt-connections',
        filter: ['==', ['get', 'kind'], 'alternate'],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': PIN.alternate, 'line-width': width, 'line-dasharray': [2.6, 1.6] },
      },
      below,
    );
    map.addLayer(
      {
        id: 'gt-connections-custom',
        type: 'line',
        source: 'gt-connections',
        filter: ['==', ['get', 'kind'], 'custom'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': PIN.ink, 'line-width': width, 'line-dasharray': [0.1, 2] },
      },
      below,
    );
  };

  /**
   * Every stop's spots that have a place, as mini-pins with the mark of their kind. They show from z11 (the
   * city pin's badge counts them before that) and add their name from z13.5; a tap opens the card on that spot.
   */
  const updateSpots = () => {
    const map = mapRef.current;
    const Marker = markerClass.current;
    spotMarks.current.forEach((marker) => marker.remove());
    spotMarks.current = [];
    if (!map || !Marker) return;
    const { stops, selectedId, text } = latest.current;
    const lines: {
      type: 'Feature';
      properties: object;
      geometry: { type: 'LineString'; coordinates: [number, number][] };
    }[] = [];
    for (const stop of stops) {
      let letter = 0;
      if (stop.spotRoute) {
        const coordinates = stop.spots
          .filter((spot) => spot.latitude !== null && spot.longitude !== null)
          .map((spot) => [spot.longitude!, spot.latitude!] as [number, number]);
        if (coordinates.length >= 2)
          lines.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates },
          });
      }
      stop.spots.forEach((spot, index) => {
        if (spot.latitude === null || spot.longitude === null) return;
        const mark = stop.spotRoute ? String.fromCharCode(65 + (letter++ % 26)) : null;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = styles.spotPin ?? '';
        el.dataset.kind = spot.kind;
        if (spot.done) el.dataset.done = 'true';
        if (stop.id === selectedId) el.dataset.current = 'true';
        el.setAttribute('aria-label', text.spot(spot.name, spot.kind, stop.label));
        const icon = document.createElement('span');
        icon.className = styles.spotPinIcon ?? '';
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = spotIconMarkup(spot.kind);
        const label = document.createElement('span');
        label.className = styles.spotPinLabel ?? '';
        label.setAttribute('aria-hidden', 'true');
        label.textContent = spot.name;
        if (mark) {
          const badge = document.createElement('span');
          badge.className = styles.spotPinLetter ?? '';
          badge.setAttribute('aria-hidden', 'true');
          badge.textContent = mark;
          el.append(badge);
          el.setAttribute('aria-label', `${mark}. ${text.spot(spot.name, spot.kind, stop.label)}`);
        }
        el.append(icon, label);
        el.addEventListener('click', (event) => {
          event.stopPropagation();
          latest.current.onOpenSpot(stop.id, index);
        });
        spotMarks.current.push(
          new Marker({ subpixelPositioning: true, element: el, anchor: 'center' })
            .setLngLat([spot.longitude, spot.latitude])
            .addTo(map),
        );
      });
    }
    // Pip's offers for the open card: the same mini-pins, dashed and see-through, not yet the person's.
    for (const spot of latest.current.pencilledSpots) {
      const el = document.createElement('span');
      el.className = styles.spotPin ?? '';
      el.dataset.kind = spot.kind;
      el.dataset.pencil = 'true';
      el.setAttribute('aria-hidden', 'true');
      const icon = document.createElement('span');
      icon.className = styles.spotPinIcon ?? '';
      icon.innerHTML = spotIconMarkup(spot.kind);
      const label = document.createElement('span');
      label.className = styles.spotPinLabel ?? '';
      label.textContent = spot.name;
      el.append(icon, label);
      spotMarks.current.push(
        new Marker({ subpixelPositioning: true, element: el, anchor: 'center' })
          .setLngLat([spot.longitude, spot.latitude])
          .addTo(map),
      );
    }
    (map.getSource('gt-spot-route') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: lines,
    });
  };

  /** How close the map is, for the mini-pins: hidden far away, marks near, marks and names close up. */
  const spotScale = (zoom: number) => {
    if (host.current)
      host.current.dataset.spots = zoom < 11 ? 'off' : zoom < 13.5 ? 'marks' : 'names';
  };

  const tripCountries = () => [
    ...new Set(latest.current.stops.map((stop) => stop.countryCode).filter(Boolean)),
  ];

  const padding = () => {
    const { inset } = latest.current;
    const container = mapRef.current?.getContainer();
    return fitPadding(
      {
        top: inset.top + 30,
        right: inset.right + 30,
        bottom: inset.bottom + 30,
        left: Math.max(inset.left, extraLeft.current) + 30,
      },
      container?.clientWidth ?? 0,
      container?.clientHeight ?? 0,
    );
  };

  /**
   * Fits the camera to `bounds`. MapLibre adds the padding kept from the last camera move to the new one, so a
   * second fit (the route after the world) could ask for twice the panel's room and be refused: the map stayed on
   * Europe for a fresh Japan trip on phones. Clearing it first makes each fit use only its own padding.
   */
  const fit = (
    map: MapLibreMap,
    bounds: [[number, number], [number, number]],
    options: Omit<Parameters<MapLibreMap['fitBounds']>[1] & object, 'padding'>,
  ) => {
    map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
    map.fitBounds(bounds, { ...options, padding: padding() });
  };

  useEffect(() => {
    if (!host.current || !apiKey) {
      setError(true);
      return;
    }
    let disposed = false;
    let map: MapLibreMap | null = null;
    let frame = 0;
    let moveFrame = 0;
    void import('maplibre-gl')
      .then(({ Map, Marker, setWorkerUrl }) => {
        if (disposed || !host.current) return;
        setWorkerUrl(
          new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString(),
        );
        markerClass.current = Marker;
        map = new Map({
          container: host.current,
          style: `https://maps.geoapify.com/v1/styles/osm-bright/style.json?apiKey=${encodeURIComponent(apiKey)}`,
          center: [40, 22],
          zoom: 1.4,
          minZoom: 0.6,
          maxZoom: 19,
          renderWorldCopies: false,
          dragRotate: false,
          pitchWithRotate: false,
          attributionControl: { compact: true },
          cooperativeGestures: Boolean(latest.current.cooperative),
          ...(latest.current.cooperative
            ? {
                locale: {
                  'CooperativeGesturesHandler.WindowsHelpText': latest.current.cooperative.windows,
                  'CooperativeGesturesHandler.MacHelpText': latest.current.cooperative.mac,
                  'CooperativeGesturesHandler.MobileHelpText': latest.current.cooperative.mobile,
                },
              }
            : {}),
        });
        map.touchZoomRotate.disableRotation();
        mapRef.current = map;

        let setupDone = false;
        const finishSetup = () => {
          if (disposed || !map || setupDone || !map.getStyle()?.layers) return;
          setupDone = true;
          window.clearTimeout(loadTimeout);
          const empty = { type: 'FeatureCollection' as const, features: [] };
          const firstSymbol = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id;
          const width = (a: number, b: number, c: number) => [
            'interpolate',
            ['linear'],
            ['zoom'],
            1,
            a,
            6,
            b,
            13,
            c,
          ];
          map.addSource('gt-route', { type: 'geojson', lineMetrics: true, data: empty });
          map.addLayer(
            {
              id: 'gt-route-casing',
              type: 'line',
              source: 'gt-route',
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-width': width(4.5, 7, 11) as never, 'line-color': '#F8F9FA' },
            },
            firstSymbol,
          );
          // The leg's way of travel shows in the line itself: a flight is an airmail dash, a walk a dotted
          // line, a boat a long dash; train, bus and car a solid line.
          const dashed = ['flight', 'walk', 'boat'];
          map.addLayer(
            {
              id: 'gt-route-core',
              type: 'line',
              source: 'gt-route',
              filter: ['!', ['in', ['get', 'mode'], ['literal', dashed]]],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-width': width(1.8, 3, 4.5) as never, 'line-color': PIN.route },
            },
            firstSymbol,
          );
          (
            [
              ['flight', [2.2, 1.4]],
              ['walk', [0.1, 1.8]],
              ['boat', [3.5, 1.6]],
            ] as const
          ).forEach(([mode, dash]) =>
            map!.addLayer(
              {
                id: `gt-route-${mode}`,
                type: 'line',
                source: 'gt-route',
                filter: ['==', ['get', 'mode'], mode],
                layout: { 'line-cap': 'round', 'line-join': 'round' },
                paint: {
                  'line-width': width(1.8, 3, 4.5) as never,
                  'line-color': PIN.route,
                  'line-dasharray': [...dash],
                },
              },
              firstSymbol,
            ),
          );
          // A city's own route between its spots (A, B, C…): a thin dashed line, only once spots show.
          map.addSource('gt-spot-route', { type: 'geojson', data: empty });
          map.addLayer({
            id: 'gt-spot-route',
            type: 'line',
            source: 'gt-spot-route',
            minzoom: 11,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': PIN.ink,
              'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.6, 16, 3] as never,
              'line-dasharray': [1.5, 1.5],
              'line-opacity': 0.8,
            },
          });
          // Which way the trip goes: small chevrons along every leg.
          map.addLayer({
            id: 'gt-route-arrows',
            type: 'symbol',
            source: 'gt-route',
            layout: {
              'symbol-placement': 'line',
              'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 1, 70, 8, 140] as never,
              'text-field': '›',
              'text-font': ['Noto Sans Bold'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 1, 13, 8, 19] as never,
              'text-keep-upright': false,
              'text-rotation-alignment': 'map',
              'text-allow-overlap': true,
              'text-ignore-placement': true,
            },
            paint: {
              'text-color': '#FFFFFF',
              'text-halo-color': PIN.route,
              'text-halo-width': 1.2,
            },
          });
          map.addLayer(
            {
              id: 'gt-route-comet',
              type: 'line',
              source: 'gt-route',
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: {
                'line-width': width(3.5, 6, 9) as never,
                'line-blur': 0.6,
                'line-gradient': cometGradient(0) as never,
                'line-opacity': reducedMotion() ? 0 : 1,
              },
            },
            firstSymbol,
          );
          poiLayers.current = restyle(map, latest.current.styleName);
          relabel(map, latest.current.locale);
          // Country fills come from a small Natural Earth file served by the app (public domain).
          void fetch('/geo/countries-110m.json')
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
              if (!data || disposed || !map || map.getSource('gt-countries')) return;
              map.addSource('gt-countries', { type: 'geojson', data });
              const water = map
                .getStyle()
                .layers.find((layer) => layer.type === 'fill' && /water|ocean/.test(layer.id))?.id;
              map.addLayer(
                {
                  id: 'gt-countries-fill',
                  type: 'fill',
                  source: 'gt-countries',
                  paint: { 'fill-color': '#000', 'fill-opacity': 0 },
                },
                water,
              );
              map.addLayer(
                {
                  id: 'gt-countries-trip',
                  type: 'line',
                  source: 'gt-countries',
                  filter: ['in', ['get', 'iso'], ['literal', ['__']]],
                  layout: { 'line-join': 'round' },
                  paint: {
                    'line-color': PIN.route,
                    'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1.2, 5, 2] as never,
                    'line-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.9, 6, 0.55] as never,
                  },
                },
                water,
              );
              styleCountries(
                map,
                latest.current.styleName,
                tripCountries(),
                latest.current.visitedCountries,
              );
            })
            .catch(() => undefined);

          setError(false);
          setReady(true);
          syncPins();
          rebuildRoute(true);
          updateConnections();
          // The leg badges are new: one between two clustered stops hides at once.
          updateClusters();
          updateSpots();
          fit(
            map,
            [
              [-170, -50],
              [170, 70],
            ],
            { duration: 0 },
          );
          if (latest.current.stops.length) controller.fitStops(false);
          latest.current.onReady?.();
          frame = requestAnimationFrame(tick);
        };

        const tick = (now: number) => {
          const current = mapRef.current;
          const source = current?.getSource('gt-route') as GeoJSONSource | undefined;
          if (current && source) {
            try {
              let animating = false;
              const features = [];
              for (const segment of segments.current.values()) {
                const p = Math.min(1, Math.max(0, (now - segment.born) / DRAW_MS));
                if (p < 1) animating = true;
                if (p <= 0) continue;
                const eased = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
                features.push({
                  type: 'Feature' as const,
                  properties: { mode: segment.mode },
                  geometry: {
                    type: 'LineString' as const,
                    coordinates: partialLine(segment.coords, eased),
                  },
                });
              }
              if (animating || routeDirty.current) {
                source.setData({ type: 'FeatureCollection', features });
                routeDirty.current = animating;
              }
              if (!reducedMotion()) {
                current.setPaintProperty(
                  'gt-route-comet',
                  'line-gradient',
                  cometGradient((now % COMET_MS) / COMET_MS) as never,
                );
              }
            } catch {
              /* A frame can race the style being replaced; the next one catches up. */
            }
          }
          frame = requestAnimationFrame(tick);
        };

        let loadTimeout = 0;
        map.on('load', finishSetup);
        map.on('style.load', finishSetup);
        map.on('idle', finishSetup);
        map.on('error', (event) => {
          const name = (event.error as { name?: string } | undefined)?.name;
          if (!disposed && name === 'WebGLNotSupportedError') setError(true);
        });
        map.on('click', (event) => {
          // A click beside a fanned-out cluster folds it back, and does nothing else.
          if (spread.current) {
            spread.current = null;
            updateLabels();
            return;
          }
          // Selecting, with the map far enough out to see countries whole: a click picks (or drops) a country.
          if (
            latest.current.tool === 'select' &&
            latest.current.onCountryClick &&
            map!.getZoom() <= COUNTRY_CLICK_MAX_ZOOM &&
            map!.getLayer('gt-countries-fill')
          ) {
            const country = map!.queryRenderedFeatures(event.point, {
              layers: ['gt-countries-fill'],
            })[0];
            const iso = country?.properties?.iso;
            if (typeof iso === 'string' && /^[A-Z]{2}$/.test(iso))
              latest.current.onCountryClick(iso);
            return;
          }
          if (latest.current.tool !== 'pin' || latest.current.phone) return;
          const point = event.point;
          const candidates = map!
            .queryRenderedFeatures([
              [point.x - 12, point.y - 12],
              [point.x + 12, point.y + 12],
            ])
            .flatMap((feature) => {
              if (
                feature.layer.type !== 'symbol' ||
                feature.geometry.type !== 'Point' ||
                /shield|housenumber/.test(feature.layer.id) ||
                feature.layer.id.startsWith('gt-')
              )
                return [];
              const name = nameOf(feature, latest.current.locale);
              const [longitude, latitude] = feature.geometry.coordinates;
              return name && longitude !== undefined && latitude !== undefined
                ? [{ name, longitude, latitude }]
                : [];
            });
          const match = nearbySymbol(point, map!.getZoom(), candidates, (pos) => map!.project(pos));
          latest.current.onPin(
            match?.longitude ?? wrapLongitude(event.lngLat.lng),
            match?.latitude ?? event.lngLat.lat,
            match?.name ?? null,
          );
        });
        // Moving the map (a drag, a zoom, a fly to a stop) folds a fanned-out cluster back.
        map.on('movestart', () => {
          if (spread.current) spread.current = null;
        });
        map.on('moveend', updateLabels);
        map.on('zoom', () => {
          spotScale(map!.getZoom());
          latest.current.onZoom(map!.getZoom());
          updateLabels();
        });
        map.on('move', () => {
          if (moveFrame) return;
          moveFrame = requestAnimationFrame(() => {
            moveFrame = 0;
            latest.current.onMove();
          });
        });
        loadTimeout = window.setTimeout(() => {
          if (map?.loaded()) finishSetup();
          else if (!disposed) setError(true);
        }, 15000);
        if (map.loaded()) finishSetup();
      })
      .catch(() => {
        if (!disposed) setError(true);
      });

    const controller: BoardMapController = {
      flyTo(longitude, latitude, zoom) {
        mapRef.current?.flyTo({
          center: [longitude, latitude],
          zoom: zoom ?? Math.max(mapRef.current.getZoom(), 15),
          speed: 0.85,
          curve: 1.45,
          padding: padding(),
          essential: true,
        });
      },
      fitStops(animate) {
        const current = mapRef.current;
        const stops = latest.current.stops;
        if (!current || !stops.length) return;
        // With a single stop the trip is "home to there": show both. With a route, the route.
        const home = stops.length === 1 ? latest.current.home : null;
        const lngs = [...stops.map((stop) => stop.longitude), ...(home ? [home.longitude] : [])];
        const lats = [...stops.map((stop) => stop.latitude), ...(home ? [home.latitude] : [])];
        const sw: [number, number] = [Math.min(...lngs), Math.min(...lats)];
        const ne: [number, number] = [Math.max(...lngs), Math.max(...lats)];
        if (sw[0] === ne[0] && sw[1] === ne[1]) {
          current.jumpTo({ center: sw, zoom: 11 });
          return;
        }
        fit(current, [sw, ne], {
          maxZoom: 9,
          duration: animate && !reducedMotion() ? 1600 : 0,
          essential: true,
        });
      },
      fitWorld() {
        const current = mapRef.current;
        if (!current) return;
        fit(
          current,
          [
            [-170, -50],
            [170, 70],
          ],
          { duration: reducedMotion() ? 0 : 1200, essential: true },
        );
      },
      fitPoints(points, left = 0) {
        const current = mapRef.current;
        if (!current || !points.length) return;
        extraLeft.current = left;
        const lngs = points.map(([lng]) => lng);
        const lats = points.map(([, lat]) => lat);
        fit(
          current,
          [
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          ],
          { maxZoom: 16, duration: reducedMotion() ? 0 : 1000, essential: true },
        );
        extraLeft.current = 0;
      },
      zoomBy(delta) {
        const current = mapRef.current;
        if (!current) return;
        if (delta > 0) current.zoomIn({ duration: reducedMotion() ? 0 : 400 });
        else current.zoomOut({ duration: reducedMotion() ? 0 : 400 });
      },
      atCrosshair(target) {
        const current = mapRef.current;
        if (!current) return null;
        return crosshairPosition(target, current.getContainer().getBoundingClientRect(), (pixel) =>
          current.unproject(pixel),
        );
      },
      project(longitude, latitude) {
        const point = mapRef.current?.project([longitude, latitude]);
        return point ? { x: point.x, y: point.y } : null;
      },
      nearby(longitude, latitude, locale) {
        const current = mapRef.current;
        if (!current) return [];
        const layers = poiLayers.current.filter((id) => current.getLayer(id));
        const features = layers.length ? current.queryRenderedFeatures({ layers }) : [];
        const distance = (feature: MapGeoJSONFeature) => {
          const [x, y] = (feature.geometry as { coordinates: number[] }).coordinates as [
            number,
            number,
          ];
          return (x - longitude) ** 2 + (y - latitude) ** 2;
        };
        const seen = new Set<string>();
        const list: NearbyPlace[] = [];
        features
          .filter((feature) => feature.properties?.name && feature.geometry.type === 'Point')
          .sort((a, b) => distance(a) - distance(b))
          .forEach((feature) => {
            const name = nameOf(feature, locale)!;
            if (seen.has(name) || list.length >= 7) return;
            seen.add(name);
            const [x, y] = (feature.geometry as { coordinates: number[] }).coordinates as [
              number,
              number,
            ];
            list.push({
              name,
              kind: String(feature.properties.subclass ?? feature.properties.class ?? ''),
              longitude: x,
              latitude: y,
            });
          });
        return list;
      },
      zoom() {
        return mapRef.current?.getZoom() ?? 1.4;
      },
      onceIdle(callback) {
        const current = mapRef.current;
        if (!current) return;
        // Wait for the fly to finish first: an "idle" before it starts would be too early.
        current.once('moveend', () => current.once('idle', callback));
      },
    };
    latest.current.controllerRef.current = controller;

    const resize = new ResizeObserver(() => mapRef.current?.resize());
    resize.observe(host.current);
    const allPins = pins.current;
    const allClusters = clusterMarks.current;
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(moveFrame);
      resize.disconnect();
      allPins.forEach((pin) => pin.marker.remove());
      allPins.clear();
      allClusters.forEach((mark) => mark.marker.remove());
      allClusters.clear();
      spread.current = null;
      legBadges.current.forEach((marker) => marker.remove());
      legBadges.current = [];
      legBadgeEnds.current = [];
      connectionBadges.current.forEach((marker) => marker.remove());
      connectionBadges.current = [];
      connectionBadgeEnds.current = [];
      latest.current.controllerRef.current = null;
      map?.remove();
      mapRef.current = null;
      markerClass.current = null;
      firstSync.current = true;
    };
    // The map is built once per key; every other prop is read through `latest`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  const { stops, selectedId, styleName, locale, tool, visitedCountries, inset, pencilled } = props;

  // A cooperative map (Ctrl + wheel to zoom) can be handed the wheel: once the person clicks into it, scrolling
  // zooms the map; clicking back on the page gives the wheel back to the page.
  const { wheelZoom } = props;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !props.cooperative) return;
    if (wheelZoom) map.cooperativeGestures.disable();
    else map.cooperativeGestures.enable();
    // `cooperative` only matters at creation; the toggle follows `wheelZoom`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheelZoom, ready]);

  // Pip's suggested stops: dashed, see-through pins with their name, until the proposal is applied. The route
  // panel lists the same suggestions in words, so these are decoration for pointer and screen alike.
  useEffect(() => {
    const map = mapRef.current;
    const Marker = markerClass.current;
    pencilMarks.current.forEach((marker) => marker.remove());
    pencilMarks.current = [];
    if (!ready || !map || !Marker) return;
    for (const stop of pencilled) {
      const el = document.createElement('div');
      el.className = styles.pencilPin ?? '';
      el.setAttribute('aria-hidden', 'true');
      el.title = latest.current.text.pencilled(stop.name);
      const head = document.createElement('span');
      head.className = styles.pencilHead ?? '';
      head.textContent = '✎';
      const label = document.createElement('span');
      label.className = styles.pencilLabel ?? '';
      label.textContent = stop.name;
      el.append(head, label);
      pencilMarks.current.push(
        new Marker({ subpixelPositioning: true, element: el, anchor: 'bottom' })
          .setLngLat([stop.longitude, stop.latitude])
          .addTo(map),
      );
    }
    return () => {
      pencilMarks.current.forEach((marker) => marker.remove());
      pencilMarks.current = [];
    };
  }, [ready, pencilled]);

  // Home: a house where the person's trips start, and a dashed leg to the first stop.
  const { home } = props;
  const firstStop = stops[0];
  useEffect(() => {
    const map = mapRef.current;
    const Marker = markerClass.current;
    homeMark.current?.remove();
    homeMark.current = null;
    if (!ready || !map || !Marker) return;
    const line = {
      type: 'FeatureCollection' as const,
      features:
        home && firstStop
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: {
                  type: 'LineString' as const,
                  coordinates: [
                    [home.longitude, home.latitude],
                    [firstStop.longitude, firstStop.latitude],
                  ],
                },
              },
            ]
          : [],
    };
    const source = map.getSource('gt-home') as GeoJSONSource | undefined;
    if (source) source.setData(line);
    else {
      map.addSource('gt-home', { type: 'geojson', data: line });
      map.addLayer({
        id: 'gt-home-leg',
        type: 'line',
        source: 'gt-home',
        paint: {
          'line-color': '#111111',
          'line-width': 2.5,
          'line-dasharray': [2, 2],
          'line-opacity': 0.6,
        },
      });
    }
    if (!home) return;
    const el = document.createElement('div');
    el.className = styles.homePin ?? '';
    el.setAttribute('aria-hidden', 'true');
    el.title = latest.current.text.home(home.name);
    const head = document.createElement('span');
    head.className = styles.homeHead ?? '';
    head.textContent = '⌂';
    const label = document.createElement('span');
    label.className = styles.homeLabel ?? '';
    label.textContent = latest.current.text.home(home.name);
    el.append(head, label);
    homeMark.current = new Marker({ subpixelPositioning: true, element: el, anchor: 'bottom' })
      .setLngLat([home.longitude, home.latitude])
      .addTo(map);
    return () => {
      homeMark.current?.remove();
      homeMark.current = null;
    };
  }, [ready, home, firstStop]);

  const { connections } = props;
  useEffect(() => {
    if (!ready) return;
    syncPins();
    rebuildRoute(false);
    updateConnections();
    updateClusters();
    updateSpots();
    if (mapRef.current) {
      styleCountries(mapRef.current, latest.current.styleName, tripCountries(), visitedCountries);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, stops, visitedCountries, connections]);

  useEffect(() => {
    if (!ready) return;
    syncPins();
    updateSpots();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selectedId]);

  // Pip's offers come and go with the card: redraw the mini-pins when they change.
  const { pencilledSpots } = props;
  useEffect(() => {
    if (!ready) return;
    updateSpots();
  }, [ready, pencilledSpots]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    poiLayers.current = restyle(map, styleName);
    styleCountries(map, styleName, tripCountries(), latest.current.visitedCountries);
  }, [ready, styleName]);

  useEffect(() => {
    if (ready && mapRef.current) relabel(mapRef.current, locale);
  }, [ready, locale]);

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas();
    if (ready && canvas) canvas.style.cursor = tool === 'pin' ? 'crosshair' : '';
  }, [ready, tool]);

  useEffect(() => {
    if (ready) updateLabels();
    // Labels and clusters read everything else through `latest`; only these change where they can go.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, inset.right]);

  return (
    <div className={styles.mapHost}>
      <div
        ref={host}
        className={styles.mapCanvas}
        role="region"
        aria-label={props.text.map}
        data-spots="off"
      />
      {!ready && !error ? <div className={styles.mapLoading}>{props.text.loading}</div> : null}
      {error ? <div className={styles.mapError}>{props.text.error}</div> : null}
    </div>
  );
}

function nameOf(feature: MapGeoJSONFeature | undefined, locale: string): string | null {
  if (!feature?.properties) return null;
  const lang = locale.split('-')[0];
  const value =
    feature.properties[`name:${lang}`] ??
    feature.properties['name:latin'] ??
    feature.properties.name;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
