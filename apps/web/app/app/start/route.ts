import { homeCity } from '@globetrot/domain';
import { createHash } from 'node:crypto';
import { getLocale, getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { actionApiClient } from '../../../lib/action-client';
import { queueEvents } from '../../../lib/analytics';
import { PLAN_DRAFT_COOKIE, readDraft } from '../../../lib/plan-draft';
import {
  EARNED_STAMPS_COOKIE,
  EARNED_STAMPS_OPTIONS,
  earnedStampsValue,
} from '../../../lib/earned-stamps';
import { SELECTED_TRIP_COOKIE } from '../../../lib/trips';

/**
 * Where sign-up lands someone who built a plan on the landing: the plan becomes their trip (ADR-0020) and the map
 * opens on it, with no onboarding to answer again. The key comes from the saved plan itself, so a second visit
 * (a double tap, a back button) finds the same trip instead of making another.
 */
export async function GET() {
  const store = await cookies();
  const raw = store.get(PLAN_DRAFT_COOKIE)?.value;
  const draft = readDraft(raw);
  if (!raw || !draft?.suggestion) redirect('/app');
  const client = await actionApiClient();
  if (!client) redirect('/login?next=%2Fapp%2Fstart');

  const locale = (await getLocale()) === 'pt-BR' ? 'pt-BR' : 'en';
  const t = await getTranslations('onboarding');
  const key = `plan-${createHash('sha256').update(raw).digest('hex').slice(0, 40)}`;
  const { origin, ...suggestion } = draft.suggestion;
  const { data, error } = await client.POST('/v1/trips/from-suggestion', {
    body: {
      ...suggestion,
      // `readDraft` only keeps a destination from the catalog, which is what the API takes.
      destination: suggestion.destination as 'japan',
      ...(origin ? { origin: origin as 'fortaleza' } : {}),
      currency: draft.currency ?? 'USD',
      monthly: draft.monthly,
      estimateLabel: t('estimateCost'),
      locale,
    },
    headers: { 'Idempotency-Key': key },
  });
  if (!data) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    redirect(code === 'TRIP_LIMIT_REACHED' || code === 'PLAN_REQUIRED' ? '/app/plan' : '/app');
  }
  // Where they leave from is their home city, unless they already have one: the map shows the trip starting there.
  const home = homeCity(origin);
  if (home) {
    const { data: preferences } = await client.GET('/v1/me/preferences');
    if (preferences && !preferences.homeCity)
      await client.PATCH('/v1/me/preferences', {
        body: {
          homeCity: locale === 'pt-BR' ? home.pt : home.en,
          homePoint: { latitude: home.latitude, longitude: home.longitude },
        },
      });
  }
  store.set(SELECTED_TRIP_COOKIE, data.id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  // A second visit finds the same trip (same key), and the id keeps it from counting twice.
  queueEvents(
    store,
    { event: 'trip_created', once: data.id },
    ...(Number(draft.monthly) > 0 ? [{ event: 'savings_goal_set' as const, once: data.id }] : []),
  );
  store.delete(PLAN_DRAFT_COOKIE);
  // The plan's stops and estimate earn the first stamps: the board celebrates them when it opens (a second visit
  // with the same key answers none, so they are celebrated once).
  const earned = earnedStampsValue(data.id, data.stampsEarned ?? []);
  if (earned) store.set(EARNED_STAMPS_COOKIE, earned, EARNED_STAMPS_OPTIONS);
  redirect('/app/board');
}
