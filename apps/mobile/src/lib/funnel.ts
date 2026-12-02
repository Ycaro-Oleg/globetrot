/**
 * What happens once someone has a session for the first time on this phone: the onboarding's answers become
 * their first trip (once: the idempotency key comes from the answers), then the notification prompt, then the app.
 */
import type { ApiClient } from '@globetrot/api-client';
import type { SupportedLocale } from '@globetrot/i18n';
import { clearAnswers, firstTripBody, loadAnswers, markOnboardingDone } from './onboarding';
import { wasAsked } from './notifications';
import { loadOfferChoice } from './offer';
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

export async function finishFunnel(
  api: ApiClient,
  locale: SupportedLocale,
  estimateLabel: string,
  today: Date = new Date(),
): Promise<'/offer' | '/notifications' | '/(tabs)'> {
  const answers = await loadAnswers();
  const body = firstTripBody(answers, today, locale, estimateLabel);
  if (body) {
    const { data } = await api.POST('/v1/trips/from-suggestion', {
      body,
      headers: { 'Idempotency-Key': answersKey(body) },
    });
    if (data) {
      await writeJson(CURRENT_TRIP_KEY, data.id);
      if (answers.month) {
        await api.PATCH('/v1/trips/{id}', {
          params: { path: { id: data.id } },
          body: { startDate: `${answers.month}-01` },
        });
      }
    }
  }
  await clearAnswers();
  await markOnboardingDone();
  // The trial was chosen before there was an account: now the store's purchase sheet can open.
  const choice = await loadOfferChoice();
  if (choice?.kind === 'trial' && purchasesAvailable()) return '/offer';
  return (await wasAsked()) ? '/(tabs)' : '/notifications';
}
