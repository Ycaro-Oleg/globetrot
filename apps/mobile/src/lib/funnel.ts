/**
 * What happens once someone has a session for the first time on this phone: the onboarding's answers become
 * their first trip (once: the idempotency key comes from the answers), then what they chose on the offer, the
 * notification prompt and the app. Answers that could not become a trip stay on the phone, to be tried again.
 */
import type { ApiClient } from '@globetrot/api-client';
import type { SupportedLocale } from '@globetrot/i18n';
import { problemCode } from './api';
import { wasAsked } from './notifications';
import { loadOfferChoice, saveOfferChoice } from './offer';
import { clearAnswers, firstTripBody, loadAnswers, markOnboardingDone } from './onboarding';
import { purchasesAvailable } from './purchases';
import { writeJson } from './storage';

export const CURRENT_TRIP_KEY = 'globetrot.trip.current';

/** A short stable key for the same answers, so a retry or a double tap finds the same trip. */
export function answersKey(body: object): string {
  const text = JSON.stringify(body);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return `onboarding-${hash.toString(36)}-${text.length}`;
}

/** `none`: the answers name no destination. `limit`: the plan has no room for another trip. */
export type FirstTrip = 'none' | 'created' | 'limit' | 'offline' | 'failed';

/** Turns the kept answers into a trip; they are forgotten only once it exists. Never throws. */
export async function createFirstTrip(
  api: ApiClient,
  locale: SupportedLocale,
  estimateLabel: string,
  today: Date = new Date(),
): Promise<FirstTrip> {
  const answers = await loadAnswers();
  const body = firstTripBody(answers, today, locale, estimateLabel);
  if (!body) {
    await clearAnswers().catch(() => undefined);
    return 'none';
  }
  try {
    const { data, error } = await api.POST('/v1/trips/from-suggestion', {
      body,
      headers: { 'Idempotency-Key': answersKey(body) },
    });
    if (!data) {
      const code = problemCode(error);
      return code === 'TRIP_LIMIT_REACHED' || code === 'PLAN_REQUIRED' ? 'limit' : 'failed';
    }
    await writeJson(CURRENT_TRIP_KEY, data.id);
    if (answers.month) {
      // The trip is there either way; without the month it only starts undated.
      await api
        .PATCH('/v1/trips/{id}', {
          params: { path: { id: data.id } },
          body: { startDate: `${answers.month}-01` },
        })
        .catch(() => undefined);
    }
    await clearAnswers();
    return 'created';
  } catch {
    // `fetch` throws only when nothing answered.
    return 'offline';
  }
}

export interface FunnelEnd {
  readonly trip: FirstTrip;
  readonly next: '/offer' | '/notifications' | '/(tabs)';
}

export async function finishFunnel(
  api: ApiClient,
  locale: SupportedLocale,
  estimateLabel: string,
  today: Date = new Date(),
): Promise<FunnelEnd> {
  const trip = await createFirstTrip(api, locale, estimateLabel, today);
  await markOnboardingDone().catch(() => undefined);
  // Something was chosen on the offer before there was an account: now the store's purchase sheet can open.
  if (await loadOfferChoice()) {
    if (purchasesAvailable()) return { trip, next: '/offer' };
    await saveOfferChoice({ kind: 'free' }).catch(() => undefined);
  }
  return { trip, next: (await wasAsked()) ? '/(tabs)' : '/notifications' };
}
