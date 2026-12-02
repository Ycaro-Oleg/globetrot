import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { apiInternalUrl } from '../../lib/api-proxy';
import { fetchCurrentUser } from '../../lib/current-user';
import {
  createServerApiClient,
  fetchStoredPreferences,
  sessionCookieHeader,
} from '../../lib/stored-preferences';
import { SITE_NAME } from '../site';
import { PLAN_DRAFT_COOKIE, readDraft } from '../../lib/plan-draft';
import { worldLandPath } from '../../lib/world-map';
import { OnboardingFlow } from './onboarding-flow';

// Depends on the visitor's cookies, so it is rendered per request.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('onboarding');
  return { title: `${t('title')} · ${SITE_NAME}` };
}

/** The country of a saved home city, from the built-in city list (preferences keep only its name and point). */
async function countryOfHome(
  options: { cookieHeader: string; apiUrl: string } | null,
  city: string | null | undefined,
  point: { latitude: number; longitude: number } | null | undefined,
): Promise<string | null> {
  if (!options || !city || !point) return null;
  try {
    const { data } = await createServerApiClient(options).GET('/v1/places/cities', {
      params: { query: { query: city, language: 'en' } },
    });
    return (
      data?.places.find(
        (place) =>
          Math.abs(place.latitude - point.latitude) < 0.2 &&
          Math.abs(place.longitude - point.longitude) < 0.2,
      )?.countryCode ?? null
    );
  } catch {
    return null;
  }
}

/** The first trip in six steps (ADR-0043). Signed in only. */
export default async function OnboardingPage() {
  const store = await cookies();
  const cookieHeader = sessionCookieHeader(store.getAll());
  const options = cookieHeader ? { cookieHeader, apiUrl: apiInternalUrl() } : null;
  const [user, preferences] = await Promise.all([
    options ? fetchCurrentUser(options) : Promise.resolve(null),
    options ? fetchStoredPreferences(options) : Promise.resolve(null),
  ]);
  if (!user) redirect('/login?next=%2Fonboarding');
  const homeCountry = await countryOfHome(options, preferences?.homeCity, preferences?.homePoint);
  // The numbers someone tried in the landing page's "Can I go?" start the savings step (plain digits only).
  const draft = readDraft(store.get(PLAN_DRAFT_COOKIE)?.value);
  return (
    <OnboardingFlow
      currency={preferences?.currency ?? 'USD'}
      homeCity={preferences?.homeCity ?? ''}
      homePoint={preferences?.homePoint ?? null}
      homeCountry={homeCountry}
      pipOptIn={preferences?.pipOptIn ?? false}
      draft={draft}
      land={worldLandPath()}
    />
  );
}
