import {
  FREE_TERMS,
  PLAN_PRICES,
  PLAN_TERMS,
  TOP_UP,
  TOP_UP_PRICES,
  TOP_UP_SMALL,
  TRIAL_TERMS,
  TRIP_PASS,
  type PaidPlan,
  type PriceCurrency,
} from '@globetrot/domain';

/**
 * The plans as the pages show them (ADR-0019, ADR-0023). Prices, credits and limits come from the domain
 * (`PLAN_PRICES`, `PLAN_TERMS`, `FREE_TERMS`), never from components; names, taglines and features are in the
 * `plans` catalog. Amounts are minor units in the price currency.
 */
export type PlanCardId = 'free' | PaidPlan;

export interface PlanCard {
  readonly id: PlanCardId;
  readonly monthlyMinor: bigint;
  readonly annualMinor: bigint;
  readonly credits: number;
  /** Trips that are not archived; null for no limit. */
  readonly maxActiveTrips: number | null;
  readonly highlighted: boolean;
}

/** The free plan and the two paid ones, priced in `currency`. */
export function planCards(currency: PriceCurrency): readonly PlanCard[] {
  return [
    {
      id: 'free',
      monthlyMinor: 0n,
      annualMinor: 0n,
      credits: FREE_TERMS.credits,
      maxActiveTrips: FREE_TERMS.maxActiveTrips,
      highlighted: false,
    },
    {
      id: 'explorer',
      ...PLAN_TERMS.explorer,
      ...PLAN_PRICES.explorer[currency],
      highlighted: true,
    },
    { id: 'voyager', ...PLAN_TERMS.voyager, ...PLAN_PRICES.voyager[currency], highlighted: false },
  ];
}

/**
 * The plans on offer (ADR-0044): the pass is the offer for one trip and Explorer for more than one. Voyager is sold only
 * to someone who already pays for a plan (or asked for it by its link), so a first purchase has less to weigh.
 */
export const offeredPlans = (currency: PriceCurrency, withVoyager = false) =>
  planCards(currency).filter((plan) => withVoyager || plan.id !== 'voyager');

export const topUpPrice = (currency: PriceCurrency) => TOP_UP_PRICES[currency];
export const topUpSmallPrice = (currency: PriceCurrency) => TOP_UP_SMALL.prices[currency];
export const tripPassPrice = (currency: PriceCurrency) => TRIP_PASS.prices[currency];

export { TOP_UP, TOP_UP_SMALL, TRIP_PASS };

/** A yearly price as a monthly one, rounded down to the cent. */
export const monthlyOfAnnual = (annualMinor: bigint) => annualMinor / 12n;

/** What a year costs less than twelve months, in whole percent, true of both plans. */
export const annualSaving = (currency: PriceCurrency) =>
  Math.min(
    ...Object.values(PLAN_PRICES).map((prices) => {
      const { monthlyMinor, annualMinor } = prices[currency];
      return Number(((monthlyMinor * 12n - annualMinor) * 100n) / (monthlyMinor * 12n));
    }),
  );

/** A plan's feature lines in the `plans` catalog. */
export const PLAN_FEATURES = {
  free: ['f1', 'f2', 'f3', 'f4'],
  explorer: ['f1', 'f5', 'f3', 'f4', 'f2'],
  voyager: ['f1', 'f2', 'f3'],
} as const satisfies Record<PlanCardId, readonly string[]>;

/** The numbers a plan's feature lines quote, so the catalog never repeats a limit the domain owns. */
export const featureValues = (plan: PlanCard) => ({
  credits: plan.credits,
  trips: plan.maxActiveTrips ?? 0,
  days: TRIAL_TERMS.days,
});
