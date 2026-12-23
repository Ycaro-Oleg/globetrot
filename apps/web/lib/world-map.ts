import countries from '../public/geo/countries-110m.json';
import { projectWorld } from './projection';

type Ring = readonly (readonly [number, number])[];
type Feature = {
  properties: { iso: string };
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
};

/** One country's outline (`iso` is empty for the two places without a code of their own). */
export interface CountryPath {
  readonly iso: string;
  readonly d: string;
}

let cached: readonly CountryPath[] | null = null;

/**
 * Every country as an SVG path in the onboarding's world projection, simplified (points closer than a unit are
 * dropped), without Antarctica. Drawn on the server once per process.
 */
export function worldCountryPaths(): readonly CountryPath[] {
  cached ??= (countries as unknown as { features: Feature[] }).features
    .map((feature) => ({ iso: feature.properties.iso, d: outline(feature.geometry) }))
    .filter(({ d }) => d !== '');
  return cached;
}

/** The whole land as one path. */
export const worldLandPath = (): string =>
  worldCountryPaths()
    .map(({ d }) => d)
    .join('');

function outline({ type, coordinates }: Feature['geometry']): string {
  const parts: string[] = [];
  for (const polygon of (type === 'Polygon' ? [coordinates] : coordinates) as Ring[][]) {
    for (const ring of polygon) {
      // Antarctica sits below the map's southern edge: skip it rather than flatten it into a strip.
      if (ring.every(([, lat]) => lat < -55)) continue;
      let last: { x: number; y: number } | null = null;
      const points: string[] = [];
      for (const [lon, lat] of ring) {
        const point = projectWorld(lon, lat);
        if (last && Math.abs(point.x - last.x) < 1 && Math.abs(point.y - last.y) < 1) continue;
        last = point;
        points.push(`${Math.round(point.x)} ${Math.round(point.y)}`);
      }
      if (points.length > 2) parts.push(`M${points.join('L')}Z`);
    }
  }
  return parts.join('');
}
