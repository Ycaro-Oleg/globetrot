import { DEFAULT_CURRENCY, DEFAULT_TRIP_STATUS, DEFAULT_TRIP_VISIBILITY } from '@globetrot/domain';
import { DEFAULT_LOCALE, isSupportedLocale, SUPPORTED_LOCALES } from '@globetrot/i18n';
import { z } from 'zod';
import { assertTripRoom } from '../billing/rules';
import { budgetOf } from '../budget/operations';
import { moneySchema } from '../budget/schemas';
import { canonicalJson } from '../canonical-json';
import { recordNewStamps } from '../checklists/stamps';
import { IdempotencyKeyReusedError, NotFoundError } from '../errors';
import { defineOperation } from '../operation';
import type { DayPlaceRecord, Ports } from '../ports';
import { photosOfStops, type SharedTripPhotos } from '../photos/operations';
import { idempotencyKeySchema, loadOwnedTrip } from './operations';
import { tripCreatedSchema, tripIdSchema, toTripView } from './schemas';

/**
 * A trip's public link (docs/product/business-rules.md#sharing-a-trip): the owner turns it on, chooses whether
 * amounts and each day's places show, and can turn it off at any time (that stays open even when the account is read-only). The page
 * shows the route, the month (never the day) and the savings answer; never the person's name or email.
 */

export const tripShareSchema = z.object({
  slug: z.string().nullable(),
  showAmounts: z.boolean(),
  showPlaces: z.boolean(),
});

export const sharedTripSchema = z.object({
  title: z.string(),
  /** The owner's interface language: the social image speaks it, like the title they wrote. */
  locale: z.enum(SUPPORTED_LOCALES),
  /** `YYYY-MM`: the month only, so nobody learns the day the house is empty. */
  startMonth: z.string().nullable(),
  totalNights: z.number().int(),
  stops: z.array(
    z.object({
      name: z.string(),
      countryCode: z.string().nullable(),
      nights: z.number().int(),
      latitude: z.number(),
      longitude: z.number(),
    }),
  ),
  savings: z.object({
    status: z.enum(['no-costs', 'saving', 'fully-saved']),
    progressBasisPoints: z.number().int(),
    readyMonth: z.string().nullable(),
  }),
  /** Only when the owner chose to show amounts. */
  amounts: z.object({ total: moneySchema, saved: moneySchema, monthly: moneySchema }).nullable(),
  /** Only when the owner chose to show places: the days that have any, numbered, never dated. */
  days: z
    .array(
      z.object({
        day: z.number().int(),
        places: z.array(
          z.object({ name: z.string(), stop: z.string().nullable(), minutes: z.number().int() }),
        ),
      }),
    )
    .nullable(),
});
export type SharedTripView = z.infer<typeof sharedTripSchema>;

export const SHARE_SLUG = /^[A-Za-z0-9_-]{22}$/;
/** Looking up a shared trip's photos, per link: the providers keep what they found, so this only stops abuse. */
const SHARED_PHOTOS_PER_MINUTE = 30;

export function createGetTripShare(deps: Pick<Ports, 'trips' | 'shares'>) {
  return defineOperation({
    name: 'getTripShare',
    kind: 'query',
    input: z.object({ tripId: tripIdSchema }),
    output: tripShareSchema,
    async handler(actor, input) {
      const trip = await loadOwnedTrip(deps.trips, actor, input.tripId);
      const share = await deps.shares.findByTrip(trip.id);
      return {
        slug: share?.slug ?? null,
        showAmounts: share?.showAmounts ?? false,
        showPlaces: share?.showPlaces ?? false,
      };
    },
  });
}

/** Turns the link on (keeping its address if it was on) and sets what it shows. */
export function createShareTrip(deps: Pick<Ports, 'unitOfWork' | 'clock' | 'ids'>) {
  return defineOperation({
    name: 'shareTrip',
    kind: 'command',
    input: z.object({
      tripId: tripIdSchema,
      showAmounts: z.boolean().default(false),
      /** Left out, the choice stays as it was: an app that does not know it never changes it. */
      showPlaces: z.boolean().optional(),
    }),
    output: tripShareSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadOwnedTrip(tx.trips, actor, input.tripId);
        const current = await tx.shares.findByTrip(trip.id);
        let slug = current?.slug;
        const options = {
          showAmounts: input.showAmounts,
          showPlaces: input.showPlaces ?? current?.showPlaces ?? false,
        };
        if (!current) {
          slug = deps.ids.newToken();
          await tx.shares.insert({
            slug,
            tripId: trip.id,
            ownerId: actor.userId,
            ...options,
            createdAt: now,
          });
        } else if (
          current.showAmounts !== options.showAmounts ||
          current.showPlaces !== options.showPlaces
        ) {
          await tx.shares.setOptions(trip.id, options);
        }
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'trip.share',
          entityType: 'trip',
          entityId: trip.id,
          metadata: options,
        });
        return { slug: slug!, ...options };
      });
    },
  });
}

/** Turns the link off for good: the old address answers "not found". */
export function createUnshareTrip(deps: Pick<Ports, 'unitOfWork' | 'clock' | 'ids'>) {
  return defineOperation({
    name: 'unshareTrip',
    kind: 'command',
    input: z.object({ tripId: tripIdSchema }),
    output: tripShareSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadOwnedTrip(tx.trips, actor, input.tripId);
        if (await tx.shares.findByTrip(trip.id)) {
          await tx.shares.deleteByTrip(trip.id);
          await tx.audit.record({
            id: deps.ids.newId(),
            occurredAt: now,
            actor,
            action: 'trip.unshare',
            entityType: 'trip',
            entityId: trip.id,
            metadata: {},
          });
        }
        return { slug: null, showAmounts: false, showPlaces: false };
      });
    },
  });
}

/**
 * The public page's data, for anyone with the link (no actor). An unknown slug, a malformed one or an archived
 * trip all answer null, so nothing tells them apart.
 */
export function createSharedTrips(
  deps: Pick<
    Ports,
    | 'shares'
    | 'trips'
    | 'destinations'
    | 'dayPlaces'
    | 'expenses'
    | 'savings'
    | 'preferences'
    | 'clock'
    | 'photos'
    | 'notablePlaces'
    | 'rateLimiter'
  >,
) {
  /** The trip behind a link that works, with its link. */
  const open = async (slug: string) => {
    if (!SHARE_SLUG.test(slug)) return null;
    const share = await deps.shares.findBySlug(slug);
    if (!share) return null;
    const trip = await deps.trips.findById(share.tripId);
    return trip && trip.status !== 'archived' ? { share, trip } : null;
  };
  return {
    /**
     * A photo of each stop's place, for the page's film. Only what the route already shows is looked up (the
     * stops), so it says nothing the page does not. Past the limit it answers no photos: the film plays without.
     */
    async photos(slug: string, language: 'en' | 'pt-BR'): Promise<SharedTripPhotos | null> {
      const found = await open(slug);
      if (!found) return null;
      const stops = [...(await deps.destinations.listByTrip(found.trip.id))].sort(
        (a, b) => a.position - b.position,
      );
      if (!deps.rateLimiter.consume(`shared-photos:${slug}`, SHARED_PHOTOS_PER_MINUTE)) {
        return { stops: stops.map(() => null) };
      }
      return { stops: await photosOfStops(deps, stops, language) };
    },
    async view(slug: string): Promise<SharedTripView | null> {
      const found = await open(slug);
      if (!found) return null;
      const { share, trip } = found;
      const [stops, expenses, savings, preferences, places] = await Promise.all([
        deps.destinations.listByTrip(trip.id),
        deps.expenses.listByTrip(trip.id),
        deps.savings.find(trip.id),
        deps.preferences.find(trip.ownerId),
        share.showPlaces ? deps.dayPlaces.listByTrip(trip.id) : null,
      ]);
      const budget = budgetOf(trip, expenses, savings, deps.clock.now());
      return sharedTripSchema.parse({
        title: trip.title,
        locale: isSupportedLocale(preferences?.locale) ? preferences.locale : DEFAULT_LOCALE,
        startMonth: trip.startDate ? trip.startDate.slice(0, 7) : null,
        totalNights: stops.reduce((sum, stop) => sum + stop.nights, 0),
        stops: [...stops]
          .sort((a, b) => a.position - b.position)
          .map((stop) => ({
            name: stop.name,
            countryCode: stop.countryCode,
            nights: stop.nights,
            latitude: stop.latitude,
            longitude: stop.longitude,
          })),
        savings: {
          status: budget.savings.status,
          progressBasisPoints: budget.savings.progressBasisPoints,
          readyMonth: budget.savings.readyMonth,
        },
        amounts: share.showAmounts
          ? { total: budget.total, saved: budget.savings.saved, monthly: budget.savings.monthly }
          : null,
        days: places ? sharedDays(places, stops) : null,
      });
    },
  };
}

/** The planned places by day, in order. Places without a day are the owner's loose ideas and stay out. */
function sharedDays(
  places: readonly DayPlaceRecord[],
  stops: readonly { readonly id: string; readonly name: string }[],
) {
  const names = new Map(stops.map((stop) => [stop.id, stop.name]));
  const byDay = new Map<number, { name: string; stop: string | null; minutes: number }[]>();
  for (const place of [...places].sort((a, b) => a.position - b.position)) {
    if (place.day === null) continue;
    const list = byDay.get(place.day) ?? [];
    list.push({
      name: place.name,
      stop: place.destinationId ? (names.get(place.destinationId) ?? null) : null,
      minutes: place.minutes,
    });
    byDay.set(place.day, list);
  }
  return [...byDay].sort(([a], [b]) => a - b).map(([day, list]) => ({ day, places: list }));
}

export const createTripFromShareFields = z.object({
  slug: z.string().regex(SHARE_SLUG).meta({ description: 'The public link’s slug (`/t/{slug}`).' }),
});

/**
 * Copies a shared trip into the actor's account (business rules, "Sharing a trip"): the route with its nights,
 * and, only if the owner shows places on the link, its spots and the places planned on each day. Never the costs, the lists, the notes, the photos or the start date:
 * the copy is a new private trip, the person's own from then on, in their currency. An unknown, malformed or
 * archived link answers "not found", like the public page.
 */
export function createCreateTripFromShare(deps: Pick<Ports, 'unitOfWork' | 'clock' | 'ids'>) {
  return defineOperation({
    name: 'createTripFromShare',
    kind: 'command',
    input: createTripFromShareFields.extend({ idempotencyKey: idempotencyKeySchema.optional() }),
    output: tripCreatedSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      const key = input.idempotencyKey;
      return deps.unitOfWork.run(async (tx) => {
        if (key !== undefined) {
          const start = await tx.idempotency.begin({
            ownerId: actor.userId,
            key,
            fingerprint: `createTripFromShare ${canonicalJson({ slug: input.slug })}`,
            createdAt: now,
          });
          if (start.state === 'mismatch') throw new IdempotencyKeyReusedError();
          if (start.state === 'replay') {
            return { ...tripCreatedSchema.parse(start.response), stampsEarned: [] };
          }
        }
        const share = await tx.shares.findBySlug(input.slug);
        const source = share ? await tx.trips.findById(share.tripId) : null;
        if (!share || !source || source.status === 'archived') throw new NotFoundError();
        await assertTripRoom(tx, actor, now);
        const [stops, places, preferences] = await Promise.all([
          tx.destinations.listByTrip(source.id),
          share.showPlaces ? tx.dayPlaces.listByTrip(source.id) : [],
          tx.preferences.find(actor.userId),
        ]);
        const trip = await tx.trips.insert({
          id: deps.ids.newId(),
          ownerId: actor.userId,
          title: source.title,
          startDate: null,
          currency: preferences?.currency ?? DEFAULT_CURRENCY,
          status: DEFAULT_TRIP_STATUS,
          visibility: DEFAULT_TRIP_VISIBILITY,
          createdAt: now,
        });
        const newIds = new Map<string, string>();
        await tx.destinations.replaceForTrip(
          trip.id,
          [...stops]
            .sort((a, b) => a.position - b.position)
            .map((stop) => {
              const id = deps.ids.newId();
              newIds.set(stop.id, id);
              return {
                id,
                placeKey: stop.placeKey,
                name: stop.name,
                countryCode: stop.countryCode,
                region: stop.region,
                latitude: stop.latitude,
                longitude: stop.longitude,
                nights: stop.nights,
                legMode: stop.legMode,
                note: null,
                visited: false,
                spotRoute: share.showPlaces && stop.spotRoute,
                spots: share.showPlaces ? stop.spots.map((spot) => ({ ...spot, done: false })) : [],
                todos: [],
                photos: [],
              };
            }),
          now,
        );
        for (const place of [...places].sort((a, b) => a.position - b.position)) {
          // The page leaves loose ideas out, so a copy does too.
          if (place.day === null) continue;
          await tx.dayPlaces.insert({
            id: deps.ids.newId(),
            tripId: trip.id,
            destinationId: place.destinationId ? (newIds.get(place.destinationId) ?? null) : null,
            name: place.name,
            minutes: place.minutes,
            day: place.day,
            position: place.position,
            createdAt: now,
          });
        }
        const { newlyEarned } = await recordNewStamps(tx, trip, now);
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'trip.create',
          entityType: 'trip',
          entityId: trip.id,
          // Never the source trip's id or owner: only that it came from a public link.
          metadata: { fromShare: true },
        });
        const view = { ...toTripView(trip), stampsEarned: newlyEarned };
        if (key !== undefined) await tx.idempotency.complete(actor.userId, key, view);
        return view;
      });
    },
  });
}
