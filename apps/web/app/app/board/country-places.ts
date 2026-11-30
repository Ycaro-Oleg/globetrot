import type { MapPlace } from './board-route';

/**
 * Countries as places on the board (owner's request, December 2026): a country can be searched by name in any of
 * the app's languages, without accents, even while the city search is down, and picked with one click on the map.
 * A country stop is a stop like any other, keyed `country:XX`, at a point inside the country. The shapes and codes
 * come from the small Natural Earth file the map already draws (public domain).
 */

export const COUNTRY_KEY_PREFIX = 'country:';
export const countryKey = (iso: string) => `${COUNTRY_KEY_PREFIX}${iso}`;
export const isCountryKey = (id: string) => id.startsWith(COUNTRY_KEY_PREFIX);

type Ring = readonly (readonly [number, number])[];
type Geometry =
  | { readonly type: 'Polygon'; readonly coordinates: readonly Ring[] }
  | { readonly type: 'MultiPolygon'; readonly coordinates: readonly (readonly Ring[])[] };
type CountryFile = {
  readonly features: readonly {
    readonly properties: { readonly iso?: string };
    readonly geometry: Geometry | null;
  }[];
};

/** The signed area and centroid of a ring (shoelace formula), in degrees: plenty for a label point. */
function ringCentroid(ring: Ring): { area: number; x: number; y: number } {
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j]!;
    const [x1, y1] = ring[i]!;
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    x += (x0 + x1) * cross;
    y += (y0 + y1) * cross;
  }
  area /= 2;
  if (area === 0) {
    const [first] = ring;
    return { area: 0, x: first?.[0] ?? 0, y: first?.[1] ?? 0 };
  }
  return { area, x: x / (6 * area), y: y / (6 * area) };
}

/** A point for the country: the centroid of its largest piece (France without its overseas parts, say). */
export function labelPoint(geometry: Geometry): [number, number] | null {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let best: { area: number; x: number; y: number } | null = null;
  for (const polygon of polygons) {
    const outer = polygon[0];
    if (!outer || outer.length < 3) continue;
    const centroid = ringCentroid(outer);
    if (!best || Math.abs(centroid.area) > Math.abs(best.area)) best = centroid;
  }
  return best ? [best.x, best.y] : null;
}

/** Each country's code and point, from the parsed Natural Earth file. */
export function countryPoints(file: CountryFile): Map<string, [number, number]> {
  const points = new Map<string, [number, number]>();
  for (const feature of file.features) {
    const iso = feature.properties.iso;
    if (!iso || !/^[A-Z]{2}$/.test(iso) || !feature.geometry || points.has(iso)) continue;
    const point = labelPoint(feature.geometry);
    if (point) points.set(iso, point);
  }
  return points;
}

let loading: Promise<Map<string, [number, number]>> | null = null;

/** The countries' points, read once per page from the file the map uses. */
export function loadCountryPoints(): Promise<Map<string, [number, number]>> {
  loading ??= fetch('/geo/countries-110m.json')
    .then((response) => (response.ok ? (response.json() as Promise<CountryFile>) : null))
    .then((file) => (file ? countryPoints(file) : new Map<string, [number, number]>()))
    .catch(() => {
      loading = null;
      return new Map<string, [number, number]>();
    });
  return loading;
}

/** A country's name in a language, or the code when the browser does not know it. */
export function countryName(iso: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(iso) ?? iso;
  } catch {
    return iso;
  }
}

/** Lower case, no accents, single spaces: "Quirguistão" and "quirguistao" match. */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** The languages a country is searched in: the person's, then English and Portuguese, the app's two. */
const SEARCH_LANGUAGES = ['en', 'pt-BR'];

/**
 * Countries whose name starts with what was typed (any word of it, in the person's language, English or
 * Portuguese), names that only contain it after them; at most `limit`, as places named in the person's language.
 */
export function searchCountries(
  query: string,
  locale: string,
  points: ReadonlyMap<string, [number, number]>,
  limit = 3,
): MapPlace[] {
  const text = fold(query);
  if (text.length < 2) return [];
  const languages = [locale, ...SEARCH_LANGUAGES.filter((language) => language !== locale)];
  const ranked: { iso: string; rank: number }[] = [];
  for (const iso of points.keys()) {
    let rank = Infinity;
    for (const language of languages) {
      const name = fold(countryName(iso, language));
      if (name === iso.toLowerCase()) continue;
      if (name.startsWith(text)) rank = Math.min(rank, 0);
      else if (name.split(/[\s-]/).some((word) => word.startsWith(text))) rank = Math.min(rank, 1);
      else if (name.includes(text)) rank = Math.min(rank, 2);
    }
    if (rank < Infinity) ranked.push({ iso, rank });
  }
  return ranked
    .sort(
      (a, b) =>
        a.rank - b.rank || countryName(a.iso, locale).localeCompare(countryName(b.iso, locale)),
    )
    .slice(0, limit)
    .map(({ iso }) => countryPlace(iso, locale, points.get(iso)!));
}

/** A country as a place the board can add as a stop. */
export function countryPlace(iso: string, locale: string, point: [number, number]): MapPlace {
  return {
    id: countryKey(iso),
    name: countryName(iso, locale),
    countryCode: iso,
    region: '',
    longitude: point[0],
    latitude: point[1],
  };
}
