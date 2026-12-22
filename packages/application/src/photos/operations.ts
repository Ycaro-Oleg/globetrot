import { z } from 'zod';
import { RateLimitedError } from '../errors';
import { defineOperation } from '../operation';
import type { DestinationRecord, NotablePlace, PlacePhoto, Ports } from '../ports';
import { loadTripFor } from '../trips/operations';
import { tripIdSchema } from '../trips/schemas';

/** Stops that get a photo and places nearby, in route order: the same cap as the Days ideas. */
export const PHOTOS_MAX_STOPS = 6;
export const PLACES_PER_STOP = 6;
export const GALLERY_SIZE = 8;
/** Fewer beautiful places than this make no gallery: a strip of one or two photos looks unfinished. */
export const GALLERY_MIN = 3;
const TRIP_PHOTOS_PER_MINUTE = 20;

export const placePhotoSchema = z.object({
  url: z.string().meta({ description: 'About 1280-1920 px wide, for a cover.' }),
  thumbUrl: z.string().meta({ description: 'About 500-940 px wide, for cards.' }),
  width: z.number().int(),
  height: z.number().int(),
  alt: z.string(),
  color: z
    .string()
    .nullable()
    .meta({ description: 'Average colour, shown while the photo loads.' }),
  credit: z
    .string()
    .nullable()
    .meta({ description: 'The photographer or author, to show with it.' }),
  source: z.enum(['pexels', 'wikimedia']),
  pageUrl: z
    .string()
    .meta({ description: 'The photo’s own page at its source (the credit links there).' }),
  license: z.string().nullable().meta({
    description: 'Licence to name with the credit ("CC BY-SA 4.0"); null when none is needed.',
  }),
});

const notablePlaceSchema = z.object({
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  url: z.string().meta({ description: 'The place’s encyclopedia article.' }),
  photo: placePhotoSchema,
});

export const tripPhotosSchema = z.object({
  /** The trip's cover: the country with the most nights, or a place at its main stop. */
  cover: placePhotoSchema.nullable(),
  countryCode: z.string().nullable().meta({
    description: 'The country the cover and the gallery show: the one with the most nights.',
  }),
  gallery: z
    .array(
      z.object({
        photo: placePhotoSchema,
        place: notablePlaceSchema.extend({ stopId: z.string() }).nullable().meta({
          description: 'The place a gallery photo shows, near which stop; null for stock photos.',
        }),
      }),
    )
    .meta({
      description:
        'Stock photos of the country, or without them the trip’s most beautiful places (nature and historic ' +
        'monuments, wide photos), which then leave the stops’ places.',
    }),
  stops: z.array(
    z.object({
      stopId: z.string(),
      photo: placePhotoSchema.nullable(),
      places: z.array(notablePlaceSchema),
    }),
  ),
});

const fold = (text: string) => text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** A country's English name (the photo provider searches best in English), or `null` for an unknown code. */
export function countryNameEn(code: string | null): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? null;
  } catch {
    return null;
  }
}

/** The country a trip is mostly in: the most nights (a day trip counts one), the earliest on a tie. */
export function mainCountry(stops: readonly Pick<DestinationRecord, 'countryCode' | 'nights'>[]) {
  const weight = new Map<string, number>();
  for (const stop of stops) {
    if (!stop.countryCode) continue;
    weight.set(stop.countryCode, (weight.get(stop.countryCode) ?? 0) + stop.nights + 1);
  }
  let best: string | null = null;
  for (const [code, total] of weight) if (best === null || total > weight.get(best)!) best = code;
  return best;
}

const KIND_ORDER: Record<NotablePlace['kind'], number> = { nature: 0, monument: 1, other: 2 };
/** A cover-worthy photo: clearly wider than tall (the banner crops it wide), big enough not to blur. */
const wide = (photo: PlacePhoto) => photo.width >= photo.height * 1.3;
const big = (photo: PlacePhoto) => photo.width >= 1280;

/**
 * The place whose photo makes the best cover: nature first (mountains, lakes, coasts), then historic monuments,
 * then any sight; among them a wide, big photo; then the most notable (the order the places came in).
 */
export function mostBeautiful(places: readonly NotablePlace[]): NotablePlace | null {
  const score = (place: NotablePlace) =>
    (wide(place.photo) ? 0 : 100) + KIND_ORDER[place.kind] * 10 + (big(place.photo) ? 0 : 1);
  return (
    places
      .map((place, index) => ({ place, index, score: score(place) }))
      .sort((a, b) => a.score - b.score || a.index - b.index)[0]?.place ?? null
  );
}

/** One stop's stock photo (when the provider is on) and the notable places near it. */
async function lookUpStop(
  deps: Pick<Ports, 'photos' | 'notablePlaces'>,
  stop: DestinationRecord,
  language: 'en' | 'pt-BR',
): Promise<{ stock: readonly PlacePhoto[]; notable: readonly NotablePlace[] }> {
  const name = countryNameEn(stop.countryCode);
  // A country picked as a stop is searched as the country; a city with its country, to tell
  // Valencia (Spain) from Valencia (Venezuela).
  const query = stop.placeKey.startsWith('country:')
    ? name
    : [stop.name, name].filter(Boolean).join(' ');
  const [stock, notable] = await Promise.all([
    query ? deps.photos.search(query, { language, limit: 1 }) : null,
    deps.notablePlaces.near(
      { latitude: stop.latitude, longitude: stop.longitude },
      { language, limit: PLACES_PER_STOP * 2 },
    ),
  ]);
  return { stock: stock ?? [], notable: notable ?? [] };
}

export const sharedTripPhotosSchema = z.object({
  stops: z.array(placePhotoSchema.nullable()).meta({
    description: 'One photo per stop, in the route’s order; null where there is none.',
  }),
});
export type SharedTripPhotos = z.infer<typeof sharedTripPhotosSchema>;

/**
 * One photo per stop, for a trip's public page (its film): the stock photo of the place, or its most beautiful
 * sight. The same photo never shows for two stops. Stops past the cap have none.
 */
export async function photosOfStops(
  deps: Pick<Ports, 'photos' | 'notablePlaces'>,
  stops: readonly DestinationRecord[],
  language: 'en' | 'pt-BR',
): Promise<(PlacePhoto | null)[]> {
  const found = await Promise.all(
    stops.slice(0, PHOTOS_MAX_STOPS).map((stop) => lookUpStop(deps, stop, language)),
  );
  const used = new Set<string>();
  return stops.map((_, index) => {
    const { stock = [], notable = [] } = found[index] ?? {};
    const photo =
      stock.find((candidate) => !used.has(candidate.pageUrl)) ??
      mostBeautiful(notable.filter((place) => !used.has(place.photo.pageUrl)))?.photo ??
      null;
    if (photo) used.add(photo.pageUrl);
    return photo;
  });
}

/**
 * Photos that bring a trip to life (ADR-0038): a cover and a gallery of the country with the most nights, a photo
 * per stop, and notable places near each stop, each with a photo of that very place. Stock photos come from the
 * photo provider when it is configured; notable places from the encyclopedia, whose photos also stand in for the
 * stock ones. Places already on the plan are left out. Everything is optional: a provider that is down only
 * leaves its part empty.
 */
export function createTripPhotos(
  deps: Pick<
    Ports,
    'trips' | 'destinations' | 'dayPlaces' | 'photos' | 'notablePlaces' | 'rateLimiter'
  >,
) {
  return defineOperation({
    name: 'tripPhotos',
    kind: 'query',
    input: z.object({ tripId: tripIdSchema, language: z.enum(['en', 'pt-BR']).default('en') }),
    output: tripPhotosSchema,
    async handler(actor, input) {
      const trip = await loadTripFor(deps.trips, actor, input.tripId, 'view');
      if (!deps.rateLimiter.consume(`photos:${actor.userId}`, TRIP_PHOTOS_PER_MINUTE)) {
        throw new RateLimitedError();
      }
      const [all, planned] = await Promise.all([
        deps.destinations.listByTrip(trip.id),
        deps.dayPlaces.listByTrip(trip.id),
      ]);
      const stops = [...all].sort((a, b) => a.position - b.position).slice(0, PHOTOS_MAX_STOPS);
      const countryCode = mainCountry(all);
      const country = countryNameEn(countryCode);
      const language = input.language;

      const stockFor = async (query: string | null, limit: number): Promise<PlacePhoto[]> =>
        query ? ((await deps.photos.search(query, { language, limit })) ?? []) : [];

      const [countryPhotos, perStop] = await Promise.all([
        // Landscapes first: mountains, coasts and old towns make the covers people stop at.
        stockFor(country && `${country} landscape`, GALLERY_SIZE + 1),
        Promise.all(
          stops.map(async (stop) => {
            return { stop, ...(await lookUpStop(deps, stop, language)) };
          }),
        ),
      ]);

      const view = (place: NotablePlace) => ({
        name: place.name,
        latitude: place.latitude,
        longitude: place.longitude,
        url: place.url,
        photo: place.photo,
      });

      // Without stock photos the cover is the most beautiful place of the main country, at any of its stops.
      const inCountry = perStop.filter(
        ({ stop }) => countryCode === null || stop.countryCode === countryCode,
      );
      const coverPlace =
        countryPhotos.length > 0
          ? null
          : mostBeautiful(inCountry.flatMap(({ notable }) => notable));
      const cover = countryPhotos[0] ?? coverPlace?.photo ?? null;

      // A place shows once, and never when it is already planned or is a stop itself.
      const taken = new Set([
        ...planned.map((place) => fold(place.name)),
        ...all.map((stop) => fold(stop.name)),
      ]);

      // The gallery: stock photos of the country, or else the trip's most beautiful places in wide photos
      // (nature, then historic monuments), taking turns between the stops, which then leave the stops' lists.
      let gallery: {
        photo: PlacePhoto;
        place: (ReturnType<typeof view> & { stopId: string }) | null;
      }[] = countryPhotos.slice(1, GALLERY_SIZE + 1).map((photo) => ({ photo, place: null }));
      if (gallery.length === 0) {
        const skip = new Set([...taken, ...(coverPlace ? [fold(coverPlace.name)] : [])]);
        const queues = perStop.map(({ stop, notable }) =>
          notable
            .map((place, rank) => ({ place, rank, stopId: stop.id }))
            .filter(({ place }) => place.kind !== 'other' && wide(place.photo))
            .sort(
              (a, b) =>
                KIND_ORDER[a.place.kind] - KIND_ORDER[b.place.kind] ||
                Number(big(b.place.photo)) - Number(big(a.place.photo)) ||
                a.rank - b.rank,
            ),
        );
        const picked: { place: NotablePlace; stopId: string }[] = [];
        while (picked.length < GALLERY_SIZE && queues.some((queue) => queue.length > 0)) {
          for (const queue of queues) {
            const next = queue.shift();
            if (!next || skip.has(fold(next.place.name)) || picked.length >= GALLERY_SIZE) continue;
            skip.add(fold(next.place.name));
            picked.push(next);
          }
        }
        if (picked.length >= GALLERY_MIN) {
          gallery = picked.map(({ place, stopId }) => ({
            photo: place.photo,
            place: { ...view(place), stopId },
          }));
          for (const { place } of picked) taken.add(fold(place.name));
        }
      }

      // Each stop's places: the ones left, near the first stop that has them.
      const stopsOut = perStop.map(({ stop, stock, notable }) => {
        const places: NotablePlace[] = [];
        for (const place of notable) {
          const key = fold(place.name);
          if (taken.has(key) || places.length >= PLACES_PER_STOP) continue;
          taken.add(key);
          places.push(place);
        }
        return {
          stopId: stop.id,
          photo: stock[0] ?? mostBeautiful(notable)?.photo ?? null,
          places: places.map(view),
        };
      });

      return { cover, countryCode, gallery, stops: stopsOut };
    },
  });
}
