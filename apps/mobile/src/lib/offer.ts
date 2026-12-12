/**
 * The offer's choice and its fallback prices: `PLAN_PRICES` in the price currency (the language's, ADR-0043) for
 * when the store's own price strings, which the stores require, are not available.
 */
import { money, PLAN_PRICES, priceCurrencyFor, type Money } from '@globetrot/domain';
import { readJson, writeJson } from './storage';

export type OfferPlan = 'explorer' | 'voyager';
export type OfferPeriod = 'year' | 'month';
export type OfferChoice =
  { kind: 'trial'; plan: OfferPlan; period: OfferPeriod } | { kind: 'free' };

export function offerPrice(
  plan: OfferPlan,
  period: OfferPeriod,
  preferredCurrency: string | null,
): Money {
  const currency = priceCurrencyFor(preferredCurrency);
  const price = PLAN_PRICES[plan][currency];
  return money(period === 'year' ? price.annualMinor : price.monthlyMinor, currency);
}

/** Percent saved by paying yearly instead of twelve months, rounded down. */
export function yearlySaving(plan: OfferPlan, preferredCurrency: string | null): number {
  const currency = priceCurrencyFor(preferredCurrency);
  const { monthlyMinor, annualMinor } = PLAN_PRICES[plan][currency];
  return Number(((monthlyMinor * 12n - annualMinor) * 100n) / (monthlyMinor * 12n));
}

const KEY = 'globetrot.offer.choice';
export const saveOfferChoice = (choice: OfferChoice) => writeJson(KEY, choice);
export const loadOfferChoice = () => readJson<OfferChoice | null>(KEY, null);
