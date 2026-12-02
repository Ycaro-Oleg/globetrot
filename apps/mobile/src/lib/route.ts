/**
 * The trip's route on the phone: the same stops the web board edits (`GET/PUT /v1/trips/{id}/destinations`,
 * which replaces the whole route). Edits are pure functions over the list, so the board can undo them (the last 50)
 * and save the result once the person pauses.
 */
import { arcBetween } from '@globetrot/client-core';

export interface Stop {
  readonly placeKey: string;
  readonly name: string;
  readonly countryCode: string | null;
  readonly region: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly nights: number;
  readonly note: string | null;
  readonly legMode: 'flight' | 'train' | 'bus' | 'car' | 'boat' | 'walk' | 'other' | null;
  readonly visited: boolean;
  readonly spotRoute: boolean;
  readonly spots: readonly {
    name: string;
    kind?: string;
    latitude: number | null;
    longitude: number | null;
    done: boolean;
  }[];
  readonly todos: readonly { text: string; done: boolean }[];
  readonly photos: readonly { mediaId: string; alt: string }[];
}

export const MAX_STOPS = 100;
export const MAX_NIGHTS = 365;
const HISTORY = 50;

/** What the API answers for a stop, without the server's own fields. */
export function toStop(row: Stop & { id?: string; position?: number }): Stop {
  const {
    placeKey,
    name,
    countryCode,
    region,
    latitude,
    longitude,
    nights,
    note,
    legMode,
    visited,
    spotRoute,
  } = row;
  return {
    placeKey,
    name,
    countryCode,
    region,
    latitude,
    longitude,
    nights,
    note,
    legMode,
    visited,
    spotRoute,
    spots: row.spots.map((s) => ({
      name: s.name,
      kind: s.kind,
      latitude: s.latitude,
      longitude: s.longitude,
      done: s.done,
    })),
    todos: row.todos.map((t) => ({ text: t.text, done: t.done })),
    photos: row.photos.map((p) => ({ mediaId: p.mediaId, alt: p.alt })),
  };
}

export function addStop(
  stops: readonly Stop[],
  place: {
    key: string;
    name: string;
    countryCode: string | null;
    region: string | null;
    latitude: number;
    longitude: number;
  },
): readonly Stop[] {
  if (stops.length >= MAX_STOPS || stops.some((s) => s.placeKey === place.key)) return stops;
  return [
    ...stops,
    {
      placeKey: place.key,
      name: place.name,
      countryCode: place.countryCode,
      region: place.region,
      latitude: place.latitude,
      longitude: place.longitude,
      nights: 1,
      note: null,
      legMode: null,
      visited: false,
      spotRoute: false,
      spots: [],
      todos: [],
      photos: [],
    },
  ];
}

export const removeStop = (stops: readonly Stop[], index: number) =>
  stops.filter((_, i) => i !== index);

/** Moves a stop one place up (-1) or down (+1): the keyboard and screen-reader path instead of dragging. */
export function moveStop(stops: readonly Stop[], index: number, by: -1 | 1): readonly Stop[] {
  const target = index + by;
  if (target < 0 || target >= stops.length) return stops;
  const next = [...stops];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

export function updateStop(
  stops: readonly Stop[],
  index: number,
  patch: Partial<Stop>,
): readonly Stop[] {
  return stops.map((stop, i) =>
    i === index
      ? {
          ...stop,
          ...patch,
          nights: Math.min(MAX_NIGHTS, Math.max(0, patch.nights ?? stop.nights)),
        }
      : stop,
  );
}

/** An undo stack: `push` the state before a change, `undo` gives it back. */
export function pushHistory(history: readonly (readonly Stop[])[], before: readonly Stop[]) {
  return [...history.slice(-(HISTORY - 1)), before];
}

/** The airmail arcs as GeoJSON lines, one per leg, for MapLibre. */
export function routeLines(stops: readonly Stop[]): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    features.push({
      type: 'Feature',
      properties: { leg: i, mode: stops[i]!.legMode ?? 'other' },
      geometry: { type: 'LineString', coordinates: arcBetween(stops[i]!, stops[i + 1]!, 48) },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** The box that holds every stop, for the camera; null with no stops. */
export function boundsOf(stops: readonly Stop[]): [number, number, number, number] | null {
  if (stops.length === 0) return null;
  const lngs = stops.map((s) => s.longitude);
  const lats = stops.map((s) => s.latitude);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}
