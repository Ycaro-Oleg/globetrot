'use server';

import { idempotencyKeySchema } from '@globetrot/application';
import { getLocale, getTranslations } from 'next-intl/server';
import {
  CHECKLIST_GROUPS,
  DESTINATION_NAME_MAX_LENGTH,
  DESTINATION_PLACE_KEY_MAX_LENGTH,
  firstSights,
  HOME_CITY_MAX_LENGTH,
  TRIP_TITLE_MAX_LENGTH,
  type ExpenseCategory,
} from '@globetrot/domain';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { queueEvents } from '../../lib/analytics';
import { PLAN_DRAFT_COOKIE } from '../../lib/plan-draft';
import { apiInternalUrl } from '../../lib/api-proxy';
import { createServerApiClient, sessionCookieHeader } from '../../lib/stored-preferences';
import { SELECTED_TRIP_COOKIE } from '../../lib/trips';

export interface OnboardingPlace {
  /** Null when the person typed a name the search could not look up: the trip starts without a stop. */
  readonly key: string | null;
  readonly name: string;
  readonly countryCode: string | null;
  readonly region: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
}

export interface OnboardingInput {
  readonly idempotencyKey: string;
  readonly homeCity: string;
  /** Where the home city is, when it was picked from the city list: the map shows the trip starting there. */
  readonly homePoint: { readonly latitude: number; readonly longitude: number } | null;
  readonly destination: OnboardingPlace;
  /** `YYYY-MM-DD`: the day the trip starts (it can change later). */
  readonly startDate: string;
  readonly nights: number;
  /** The trip's currency: the person's own by default, or the one they picked. */
  readonly currency: string;
  /** The whole trip's cost, estimated or typed (a plain decimal): stored as the trip's guess. */
  readonly estimate: string;
  /** The estimate's parts by budget category, adding up to it; empty when the person typed the total. */
  readonly lines: readonly { readonly category: ExpenseCategory; readonly amount: string }[];
  readonly saved: string;
  readonly monthly: string;
  /** Within the person's own country: the lists start without the passport, the visa and the bank abroad. */
  readonly domestic: boolean;
  /** Adds what someone who never flew needs to know to the lists. */
  readonly firstFlight: boolean;
  readonly pipOptIn: boolean;
}

/** The suggested items that only a trip abroad needs (`listsPage.suggestions`). */
const ABROAD_ONLY: Readonly<Record<string, readonly string[]>> = {
  documents: ['s1', 's2'],
  money: ['s1', 's2'],
};

/**
 * Turns the onboarding answers into a real trip, through the same API as everything else: the preferences (home
 * city, Pip), the trip in the person's currency, its first stop (with the sights to start with, in a researched city),
 * the whole cost as the trip's guess, and the savings. Then it opens the map. Any failure stops and says so; nothing is invented on the way.
 */
export async function finishOnboarding(input: OnboardingInput): Promise<{ error: true }> {
  const store = await cookies();
  const cookieHeader = sessionCookieHeader(store.getAll());
  if (!cookieHeader) redirect('/login?next=%2Fonboarding');
  const key = idempotencyKeySchema.safeParse(input.idempotencyKey);
  if (!key.success || !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) return { error: true };
  const client = createServerApiClient({ cookieHeader, apiUrl: apiInternalUrl() });
  const t = await getTranslations('onboarding');

  const preferences = await client.PATCH('/v1/me/preferences', {
    body: {
      ...(input.homeCity.trim()
        ? {
            homeCity: input.homeCity.trim().slice(0, HOME_CITY_MAX_LENGTH),
            homePoint: input.homePoint,
          }
        : {}),
      pipOptIn: input.pipOptIn,
    },
  });
  if (!preferences.data) return { error: true };

  const trip = await client.POST('/v1/trips', {
    body: {
      title: input.destination.name.slice(0, TRIP_TITLE_MAX_LENGTH),
      currency: /^[A-Z]{3}$/.test(input.currency) ? input.currency : preferences.data.currency,
      startDate: input.startDate,
    },
    headers: { 'Idempotency-Key': key.data },
  });
  if (!trip.data) return { error: true };
  const tripId = trip.data.id;
  store.set(SELECTED_TRIP_COOKIE, tripId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });

  const place = input.destination;
  const pt = (await getLocale()) === 'pt-BR';
  const nights = Math.max(0, Math.min(365, Math.round(input.nights)));
  const route =
    place.key !== null && place.latitude !== null && place.longitude !== null
      ? await client.PUT('/v1/trips/{id}/destinations', {
          params: { path: { id: tripId } },
          body: {
            destinations: [
              {
                placeKey: place.key.slice(0, DESTINATION_PLACE_KEY_MAX_LENGTH),
                name: place.name.slice(0, DESTINATION_NAME_MAX_LENGTH),
                countryCode: place.countryCode,
                region: place.region,
                latitude: place.latitude,
                longitude: place.longitude,
                nights,
                spots: firstSights(place, nights + 1).map((sight) => ({
                  name: pt ? sight.namePt : sight.name,
                  kind: sight.kind,
                  latitude: sight.latitude,
                  longitude: sight.longitude,
                })),
              },
            ],
          },
        })
      : { data: true };
  // The sights start on the days too. Only a convenience: the itinerary offers it again when this fails.
  if (route.data && place.key !== null) {
    await client
      .POST('/v1/trips/{id}/day-places/from-map', { params: { path: { id: tripId } } })
      .catch(() => null);
  }
  const cost = await client.POST('/v1/trips/{id}/expenses', {
    params: { path: { id: tripId } },
    body: {
      description: t('estimateCost'),
      category: 'other',
      status: 'estimate',
      amount: input.estimate,
      currency: trip.data.currency,
      // The guess stands for the whole trip: real costs added later come out of it.
      guess: true,
      ...(input.lines.length > 0 ? { guessLines: [...input.lines] } : {}),
    },
  });
  const savings = await client.PUT('/v1/trips/{id}/savings', {
    params: { path: { id: tripId } },
    body: { saved: input.saved || '0', monthly: input.monthly || '0' },
  });
  // The first trip starts with the suggested lists in the person's language, so Lists is useful at once.
  const suggestions = await getTranslations('listsPage.suggestions');
  const itemsOf = (group: (typeof CHECKLIST_GROUPS)[number]) => [
    ...Object.entries(suggestions.raw(group) as Record<string, string>)
      .filter(([key]) => !input.domestic || !ABROAD_ONLY[group]?.includes(key))
      .map(([, label]) => label),
    ...(input.firstFlight
      ? Object.values(t.raw(`firstFlight.items.${group}`) as Record<string, string>)
      : []),
  ];
  await client
    .POST('/v1/trips/{id}/checklist', {
      params: { path: { id: tripId } },
      body: {
        items: CHECKLIST_GROUPS.flatMap((group) =>
          itemsOf(group).map((label) => ({ group, label })),
        ),
      },
    })
    .catch(() => null);
  if (!route.data || !cost.data || !savings.data) return { error: true };
  // Counted now that the trip exists, once per trip (the next page sends them).
  queueEvents(
    store,
    { event: 'first_trip', once: tripId },
    { event: 'trip_created', once: tripId },
    ...(Number(input.monthly) > 0 ? [{ event: 'savings_goal_set' as const, once: tripId }] : []),
  );
  // The landing's numbers have done their job.
  store.delete(PLAN_DRAFT_COOKIE);
  redirect('/app/board');
}
