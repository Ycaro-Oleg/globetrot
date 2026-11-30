import type {
  NotablePlace,
  NotablePlacesPort,
  PhotoSearchPort,
  PlacePhoto,
} from '@globetrot/application';

/**
 * The photo providers of ADR-0038, behind `PhotoSearchPort` and `NotablePlacesPort`. Photos are hotlinked from
 * the providers' own servers, never copied; the answers (links and credits) are kept in memory for a day, so a
 * trip opened again costs no call. Failures (no key, timeouts, provider errors) answer `null`, never thrown with
 * the request URL.
 */

const TIMEOUT_MS = 5000;
const TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;

/** A small time-limited cache: the oldest entry leaves first once it is full. */
function memo<T>() {
  const entries = new Map<string, { at: number; value: T }>();
  return {
    get(key: string): T | undefined {
      const hit = entries.get(key);
      return hit && Date.now() - hit.at < TTL_MS ? hit.value : undefined;
    },
    set(key: string, value: T) {
      if (entries.size >= CACHE_MAX) entries.delete(entries.keys().next().value!);
      entries.set(key, { at: Date.now(), value });
    },
  };
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

// --- Pexels --------------------------------------------------------------------------------------------

/** Each search asks Pexels for this many photos and keeps them; callers take what they need. */
const PEXELS_PAGE = 10;

/** One Pexels photo, or `null` when a link is missing or not Pexels' own. */
export function toPexelsPhoto(raw: Record<string, unknown>): PlacePhoto | null {
  const src = (raw.src ?? {}) as Record<string, unknown>;
  const original = text(src.original, 500);
  const page = text(raw.url, 500);
  const width = Number(raw.width);
  const height = Number(raw.height);
  if (
    !original?.startsWith('https://images.pexels.com/') ||
    !page?.startsWith('https://www.pexels.com/') ||
    !(width > 0 && height > 0)
  ) {
    return null;
  }
  // Pexels resizes on its side: a cover-sized and a card-sized copy of the same photo.
  const sized = (w: number) => `${original}?auto=compress&cs=tinysrgb&w=${w}`;
  const color = text(raw.avg_color, 7);
  return {
    url: sized(1920),
    thumbUrl: sized(640),
    width,
    height,
    alt: text(raw.alt, 200) ?? '',
    color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : null,
    credit: text(raw.photographer, 80),
    source: 'pexels',
    pageUrl: page,
    license: null,
  };
}

/** Pexels search (https://www.pexels.com/api/documentation/): landscape photos, in the person's language. */
export function createPexelsPhotos(
  apiKey: string | null,
  fetcher: typeof fetch = fetch,
): PhotoSearchPort {
  const cache = memo<PlacePhoto[]>();
  return {
    async search(query, { language, limit }) {
      if (!apiKey) return null;
      const locale = language === 'pt-BR' ? 'pt-BR' : 'en-US';
      const key = `${locale}:${query.toLowerCase()}`;
      const cached = cache.get(key);
      if (cached) return cached.slice(0, limit);
      const url = new URL('https://api.pexels.com/v1/search');
      url.searchParams.set('query', query);
      url.searchParams.set('orientation', 'landscape');
      url.searchParams.set('per_page', String(PEXELS_PAGE));
      url.searchParams.set('locale', locale);
      try {
        const response = await fetcher(url, {
          headers: { Authorization: apiKey },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) return null;
        const body = (await response.json()) as { photos?: Record<string, unknown>[] };
        const photos = (body.photos ?? [])
          .map(toPexelsPhoto)
          .filter((photo): photo is PlacePhoto => photo !== null);
        cache.set(key, photos);
        return photos.slice(0, limit);
      } catch {
        return null;
      }
    },
  };
}

// --- Wikipedia -----------------------------------------------------------------------------------------

/**
 * How far from a stop to look: a city's own sights first; a small town often has none with a photo within 10 km,
 * so the search widens once to the mountains and lakes around it.
 */
const RADII_KM = [10, 40] as const;
const ENOUGH_PLACES = 3;
/** Cards are about 250 px wide (500 for sharp screens); a cover about 1280 px. Wikimedia's standard sizes. */
const THUMB_PX = 500;
const COVER_PX = 1280;

/** Short descriptions of places to visit ("Palace in Sintra, Portugal", "Lake in Kyrgyzstan"). */
const SIGHT = new RegExp(
  `\\b(${[
    'castles?',
    'palaces?',
    'towers?',
    'monaster(y|ies)',
    'abbey',
    'convent',
    'church',
    'cathedral',
    'basilica',
    'chapel',
    'mosque',
    'minaret',
    'temple',
    'shrine',
    'synagogue',
    'museums?',
    'gallery',
    'monuments?',
    'memorial',
    'statue',
    'squares?',
    'plaza',
    'gardens?',
    'parks?',
    'bridge',
    'forts?',
    'fortress',
    'fortified',
    'citadel',
    'ruins?',
    'archaeological',
    'petroglyphs?',
    'viewpoint',
    'lighthouse',
    'beach',
    'lakes?',
    'mountains?',
    'peaks?',
    'volcano',
    'waterfalls?',
    'falls',
    'caves?',
    'islands?',
    'reserve',
    'valley',
    'gorge',
    'canyon',
    'glacier',
    'pass',
    'market',
    'bazaar',
    'caravanserai',
    'theat(re|er)',
    'opera',
    'aqueduct',
    'walls',
    'gate',
    'arch',
    'mausoleum',
    'tomb',
    'necropolis',
    'cemetery',
    'zoo',
    'aquarium',
    'botanic\\w*',
    'landmark',
    'historic',
    'heritage',
    'funicular',
    'elevator',
    'lift',
    'neighbou?rhood',
    'quarter',
    'library',
    'frigate',
    'rock formation',
    'hot springs?',
    'promenade',
    'boulevard',
    'street',
    'avenue',
  ].join('|')})\\b`,
  'i',
);

/** What a sight word can still describe without being one to visit: transport, schools, events, the past. */
const NOT_A_SIGHT =
  /\b(station|stadium|school|university|college|hospital|company|hotel|restaurant|shopping|mall|battle|earthquake|disaster|accident|derailment|tournament|football|defunct|former|demolished|destroyed|parish|municipality|district of|archdiocese|diocese)\b/i;

/** Page images that are not photos of the place: logos, maps, coats of arms, flags, drawings. */
const NOT_A_PHOTO =
  /logo|map|coat[_ ]of[_ ]arms|bras[aã]o|flag|seal|emblem|diagram|\.(svg|png|gif|tiff?)$/i;

const WIKIMEDIA_IMAGE = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;

type WikiPage = {
  title?: string;
  /** The search rank: 1 is the article the most others link to. */
  index?: number;
  description?: string;
  pageimage?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
  original?: { source?: string; width?: number; height?: number };
  coordinates?: { lat?: number; lon?: number }[];
  langlinks?: { lang?: string; title?: string }[];
};

/** "Belém Tower (Lisbon)" → "Belém Tower". */
const plainTitle = (title: string) => title.replace(/\s*\([^)]*\)\s*$/, '').trim();

/** An HTML credit from Commons' metadata ("<a …>Jane</a>") as plain text. */
export function plainCredit(html: string | undefined): string | null {
  if (!html) return null;
  const plain = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Commons often gives a name twice, in two languages ("Unknown author Unknown author"): once is enough.
  const words = plain.split(' ');
  const half = words.length / 2;
  const once =
    Number.isInteger(half) && words.slice(0, half).join(' ') === words.slice(half).join(' ')
      ? words.slice(0, half).join(' ')
      : plain;
  // No name is no credit: the page then says "unknown author" in the person's language.
  if (!once || /^(unknown|unknown author|anonymous|author unknown)$/i.test(once)) return null;
  return once.slice(0, 80);
}

/**
 * The places to visit among the articles around a point, most linked-to first: a description that says it is a
 * sight (and not a station or a school), coordinates, and a free photo of the place (not a logo, map or drawing).
 */
export function pickNotablePages(pages: readonly WikiPage[]): WikiPage[] {
  return pages
    .filter(
      (page) =>
        page.title &&
        page.coordinates?.[0] &&
        page.thumbnail?.source &&
        page.pageimage &&
        !NOT_A_PHOTO.test(page.pageimage) &&
        SIGHT.test(page.description ?? '') &&
        !NOT_A_SIGHT.test(page.description ?? ''),
    )
    .sort((a, b) => (a.index ?? Infinity) - (b.index ?? Infinity));
}

/** A notable page with its photo's credit, or `null` when a link is not Wikimedia's own. */
export function toNotablePlace(
  page: WikiPage,
  credit: { readonly artist: string | null; readonly license: string | null } | undefined,
  language: string,
): NotablePlace | null {
  const thumb = page.thumbnail?.source;
  const point = page.coordinates?.[0];
  if (!page.title || !page.pageimage || !thumb || !WIKIMEDIA_IMAGE.test(thumb)) return null;
  if (typeof point?.lat !== 'number' || typeof point.lon !== 'number') return null;
  const local =
    language === 'pt-BR' ? page.langlinks?.find((link) => link.lang === 'pt')?.title : undefined;
  const name = plainTitle(local ?? page.title);
  const article = (host: string, title: string) =>
    `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
  const url = local ? article('pt.wikipedia.org', local) : article('en.wikipedia.org', page.title);
  const width = page.original?.width ?? page.thumbnail?.width ?? 0;
  const height = page.original?.height ?? page.thumbnail?.height ?? 0;
  // A cover-sized copy from Wikimedia's thumbnailer when the original is big enough, else the original.
  const sized = /\/\d+px-([^/?]+)(\?.*)?$/;
  const big =
    width > COVER_PX && sized.test(thumb)
      ? thumb.replace(sized, `/${COVER_PX}px-$1$2`)
      : (page.original?.source ?? thumb);
  const file = page.pageimage.replace(/ /g, '_');
  // Free photos live on Commons; the few uploaded to the English Wikipedia itself have their page there.
  const pageUrl = thumb.includes('/wikipedia/commons/')
    ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`
    : `https://en.wikipedia.org/wiki/File:${encodeURIComponent(file)}`;
  return {
    name,
    latitude: point.lat,
    longitude: point.lon,
    url,
    photo: {
      url: big,
      thumbUrl: thumb,
      width,
      height,
      alt: name,
      color: null,
      credit: credit?.artist ?? null,
      source: 'wikimedia',
      pageUrl,
      license: credit?.license ?? null,
    },
  };
}

/**
 * Wikipedia's search around a point (the English edition, the most complete, with Portuguese titles when asked),
 * ranked by how many articles link to each: notable places with their article's free photo, and each photo's
 * author and licence from Commons.
 */
export function createWikipediaPlaces(
  userAgent: string,
  fetcher: typeof fetch = fetch,
): NotablePlacesPort {
  const cache = memo<NotablePlace[]>();
  async function api(params: Record<string, string>) {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    for (const [name, value] of Object.entries({
      action: 'query',
      format: 'json',
      formatversion: '2',
      ...params,
    })) {
      url.searchParams.set(name, value);
    }
    const response = await fetcher(url, {
      headers: { 'User-Agent': userAgent },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Wikipedia answered ${response.status}`);
    return (await response.json()) as { query?: Record<string, unknown> };
  }

  /** The sights within `km` of the point, most linked-to first. */
  async function around(point: { latitude: number; longitude: number }, km: number) {
    const found = await api({
      generator: 'search',
      gsrsearch: `nearcoord:${km}km,${point.latitude},${point.longitude}`,
      gsrsort: 'incoming_links_desc',
      gsrlimit: '50',
      gsrnamespace: '0',
      prop: 'pageimages|description|coordinates|langlinks',
      piprop: 'thumbnail|name|original',
      pithumbsize: String(THUMB_PX),
      pilicense: 'free',
      pilimit: 'max',
      colimit: 'max',
      lllang: 'pt',
      lllimit: 'max',
    });
    return pickNotablePages((found.query?.pages ?? []) as WikiPage[]);
  }

  return {
    async near(point, { language, limit }) {
      const key = `${point.latitude.toFixed(2)},${point.longitude.toFixed(2)},${language}`;
      const cached = cache.get(key);
      if (cached) return cached.slice(0, limit);
      try {
        let pages: WikiPage[] = [];
        for (const km of RADII_KM) {
          const seen = new Set(pages.map((page) => page.title));
          pages = [...pages, ...(await around(point, km)).filter((page) => !seen.has(page.title))];
          if (pages.length >= ENOUGH_PLACES) break;
        }
        pages = pages.slice(0, 12);
        // Each photo's author and licence, in one call for all of them.
        const credits = new Map<string, { artist: string | null; license: string | null }>();
        if (pages.length > 0) {
          const info = await api({
            prop: 'imageinfo',
            iiprop: 'extmetadata',
            iiextmetadatafilter: 'Artist|LicenseShortName',
            titles: pages.map((page) => `File:${page.pageimage}`).join('|'),
          });
          type FilePage = {
            title?: string;
            imageinfo?: { extmetadata?: Record<string, { value?: string }> }[];
          };
          for (const file of (info.query?.pages ?? []) as FilePage[]) {
            const meta = file.imageinfo?.[0]?.extmetadata;
            if (!file.title || !meta) continue;
            credits.set(file.title.replace(/^File:/, '').replace(/_/g, ' '), {
              artist: plainCredit(meta.Artist?.value),
              license: text(meta.LicenseShortName?.value, 40),
            });
          }
        }
        const places = pages
          .map((page) =>
            toNotablePlace(page, credits.get(page.pageimage!.replace(/_/g, ' ')), language),
          )
          .filter((place): place is NotablePlace => place !== null);
        cache.set(key, places);
        return places.slice(0, limit);
      } catch {
        return null;
      }
    },
  };
}
