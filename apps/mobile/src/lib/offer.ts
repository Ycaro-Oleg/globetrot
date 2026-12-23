/**
 * What someone chose on the offer before they had an account: kept through the sign-up, so the store's sheet opens on
 * the same thing right after it. Prices are the store's (`useStore`), never ours.
 */
import { readJson, writeJson } from './storage';

export type OfferPlan = 'explorer' | 'voyager';
export type OfferPeriod = 'year' | 'month';
export type OfferChoice =
  { kind: 'plan'; plan: OfferPlan; period: OfferPeriod } | { kind: 'pass' } | { kind: 'free' };

const KEY = 'globetrot.offer.choice';
export const saveOfferChoice = (choice: OfferChoice) => writeJson(KEY, choice);

/** The choice still to be carried out, or null (nothing chosen, or the free plan). */
export async function loadOfferChoice(): Promise<Exclude<OfferChoice, { kind: 'free' }> | null> {
  const kept = await readJson<OfferChoice | null>(KEY, null);
  if (kept?.kind === 'pass') return kept;
  if (kept?.kind !== 'plan') return null;
  const known =
    (kept.plan === 'explorer' || kept.plan === 'voyager') &&
    (kept.period === 'year' || kept.period === 'month');
  return known ? kept : null;
}
