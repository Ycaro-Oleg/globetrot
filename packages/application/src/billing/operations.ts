import {
  BILLING_INTERVALS,
  creditBalance,
  PAID_PLANS,
  PIP_DAILY_CAP,
  PRICE_CURRENCIES,
  SUBSCRIPTION_STATUSES,
  trialDaysLeft,
} from '@globetrot/domain';
import { DEFAULT_LOCALE, startingCurrency } from '@globetrot/i18n';
import { z } from 'zod';
import type { Actor } from '../actor';
import { NotFoundError, UnavailableError, ValidationError } from '../errors';
import { defineOperation, type Operation } from '../operation';
import type { Ports } from '../ports';
import { createPaymentEvents } from './payment-events';
import { assertCanChange, OPEN_WHEN_READ_ONLY, planGrants, tripCount } from './rules';

export const billingSchema = z.object({
  access: z.enum(['trial', 'explorer', 'voyager', 'free']),
  /** More counted trips than the plan keeps: changes wait until some are archived, passed or a plan is chosen. */
  overLimit: z.boolean(),
  /** The currency prices are shown in: BRL when the person chose reais, else USD (ADR-0023). */
  priceCurrency: z.enum(PRICE_CURRENCIES),
  /** Free trip passes earned by referring friends and not used yet (ADR-0029). */
  passCredits: z.number().int(),
  /** Trips with a pass that still holds, and until when. */
  passes: z.array(z.object({ tripId: z.string(), validUntil: z.string() })),
  trialEndsAt: z.string(),
  trialDaysLeft: z.number().int(),
  plan: z.enum(PAID_PLANS).nullable(),
  interval: z.enum(BILLING_INTERVALS as [string, ...string[]]).nullable(),
  status: z.enum(SUBSCRIPTION_STATUSES).nullable(),
  renewsAt: z.string().nullable(),
  /** The last day of a canceled plan that still runs. */
  endsAt: z.string().nullable(),
  /** Who charges the plan: `stripe` (manage it on the web) or a store (manage it there, ADR-0041). */
  provider: z.enum(['stripe', 'app_store', 'play_store']).nullable(),
  maxActiveTrips: z.number().int().nullable(),
  activeTrips: z.number().int(),
  /** Active trips without a pass: the ones the plan's limit counts. */
  countedTrips: z.number().int(),
  credits: z.object({
    monthly: z.number().int(),
    monthlyLeft: z.number().int(),
    topUpLeft: z.number().int(),
    total: z.number().int(),
    periodEnd: z.string(),
    dailyCap: z.number().int(),
  }),
});

/** The account's plan, trial and Pip credits, for the plan page, the banners and Pip. */
export function createGetBilling(
  deps: Pick<Ports, 'billing' | 'trips' | 'assistant' | 'preferences' | 'clock'>,
) {
  return defineOperation({
    name: 'getBilling',
    kind: 'query',
    input: z.object({}),
    output: billingSchema,
    async handler(actor) {
      const now = deps.clock.now();
      const count = await tripCount(deps, actor, now);
      const { rights, passed } = count;
      const [used, account, preferences] = await Promise.all([
        deps.assistant.countRequestsSince(actor.userId, rights.periodStart),
        deps.billing.findAccount(actor.userId),
        deps.preferences.find(actor.userId),
      ]);
      const balance = creditBalance({
        entitlements: rights,
        usedInPeriod: used,
        topUpBalance: account?.topUpBalance ?? 0,
      });
      return {
        access: rights.access,
        overLimit: count.over,
        priceCurrency: startingCurrency(preferences?.locale ?? DEFAULT_LOCALE),
        passCredits: account?.passCredits ?? 0,
        passes: (account?.passes ?? [])
          .filter((pass) => passed.has(pass.tripId) && pass.validUntil > now)
          .map((pass) => ({ tripId: pass.tripId, validUntil: pass.validUntil.toISOString() })),
        trialEndsAt: rights.trialEndsAt.toISOString(),
        trialDaysLeft: trialDaysLeft(rights.trialEndsAt, now),
        plan: rights.plan,
        interval: rights.interval,
        status: rights.status,
        renewsAt: rights.renewsAt?.toISOString() ?? null,
        endsAt: rights.endsAt?.toISOString() ?? null,
        provider: rights.plan ? (account?.provider ?? 'stripe') : null,
        maxActiveTrips: rights.maxActiveTrips,
        activeTrips: count.active,
        countedTrips: count.counted,
        credits: {
          monthly: rights.credits,
          monthlyLeft: balance.monthlyLeft,
          topUpLeft: balance.topUpLeft,
          total: balance.total,
          periodEnd: rights.periodEnd.toISOString(),
          dailyCap: PIP_DAILY_CAP,
        },
      };
    },
  });
}

/**
 * Wraps a command so it runs only while the account holds no more trips than its plan keeps. Queries and the
 * commands in `OPEN_WHEN_READ_ONLY` pass through untouched.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function guardReadOnly<T extends Operation<any, any>>(
  operation: T,
  deps: Pick<Ports, 'billing' | 'trips' | 'clock'>,
): T {
  if (operation.kind !== 'command' || OPEN_WHEN_READ_ONLY.has(operation.name)) return operation;
  return {
    ...operation,
    async execute(actor: Actor, input: unknown) {
      await assertCanChange(deps, actor, deps.clock.now());
      return operation.execute(actor, input);
    },
  };
}

/**
 * A hosted checkout for a plan, extra Pip credits or a trip pass, in the person's price currency. Open even over
 * the trip limit: that is how the account opens again. A pass is only for one's own trip. No plan while a store
 * charges for one: the person would pay twice, and only the store can cancel its own (ADR-0042). Whoever already pays
 * Stripe for a plan goes to its portal, where plans are switched: a checkout would start a second subscription.
 */
export function createStartCheckout(
  deps: Pick<Ports, 'users' | 'billing' | 'payments' | 'preferences' | 'trips' | 'clock'>,
) {
  return defineOperation({
    name: 'startCheckout',
    kind: 'command',
    input: z.object({
      item: z.enum(['explorer', 'voyager', 'top-up', 'top-up-small', 'trip-pass']),
      interval: z.enum(['month', 'year']).default('month'),
      tripId: z
        .uuid()
        .optional()
        .meta({ description: 'The trip a pass is for (`trip-pass` only).' }),
    }),
    output: z.object({ url: z.string() }),
    async handler(actor, input) {
      const user = await deps.users.findById(actor.userId);
      if (!user) throw new NotFoundError();
      if (input.item === 'explorer' || input.item === 'voyager') {
        const account = await deps.billing.findAccount(actor.userId);
        const running = account !== null && planGrants(account, deps.clock.now());
        const inStore = (account?.provider ?? 'stripe') !== 'stripe';
        if (running && inStore) {
          throw new ValidationError([
            {
              field: 'item',
              code: 'store_plan_running',
              message: 'The plan is charged by the app store: change or cancel it there',
            },
          ]);
        }
        const customer =
          running && account.subscription?.status !== 'canceled'
            ? await deps.billing.findProviderCustomer(actor.userId)
            : null;
        if (customer) {
          const url = await deps.payments.portalUrl({ providerCustomerId: customer });
          if (!url) throw new UnavailableError('Payments are not switched on yet');
          return { url };
        }
      }
      let tripId: string | undefined;
      if (input.item === 'trip-pass') {
        const trip = input.tripId ? await deps.trips.findById(input.tripId) : null;
        if (!trip || trip.ownerId !== actor.userId) throw new NotFoundError();
        tripId = trip.id;
      }
      const preferences = await deps.preferences.find(actor.userId);
      const url = await deps.payments.checkoutUrl({
        userId: actor.userId,
        email: user.email,
        item: input.item,
        interval: input.interval,
        currency: startingCurrency(preferences?.locale ?? DEFAULT_LOCALE),
        ...(tripId ? { tripId } : {}),
      });
      if (!url) throw new UnavailableError('Payments are not switched on yet');
      return { url };
    },
  });
}

/** The provider's page to manage the plan (card, switch, cancel), once the account has paid. */
export function createOpenBillingPortal(deps: Pick<Ports, 'billing' | 'payments'>) {
  return defineOperation({
    name: 'openBillingPortal',
    kind: 'command',
    input: z.object({}),
    output: z.object({ url: z.string() }),
    async handler(actor) {
      const customer = await deps.billing.findProviderCustomer(actor.userId);
      if (!customer) throw new NotFoundError('There is no payment to manage yet');
      const url = await deps.payments.portalUrl({ providerCustomerId: customer });
      if (!url) throw new UnavailableError('Payments are not switched on yet');
      return { url };
    },
  });
}

/**
 * Makes the account match the stores right after a purchase or a restore in the app (ADR-0041), instead of waiting
 * for RevenueCat's webhook. Safe to repeat: every event is applied "as it is now", once per payment.
 */
export function createSyncStorePurchases(
  deps: Pick<
    Ports,
    | 'store'
    | 'users'
    | 'billing'
    | 'payments'
    | 'trips'
    | 'destinations'
    | 'unitOfWork'
    | 'clock'
    | 'ids'
  >,
) {
  return defineOperation({
    name: 'syncStorePurchases',
    kind: 'command',
    input: z.object({}),
    output: z.object({ applied: z.number().int() }),
    async handler(actor) {
      if (!deps.store) throw new UnavailableError('Store purchases are not switched on');
      const events = createPaymentEvents(deps);
      let applied = 0;
      for (const event of await deps.store.eventsFor(actor.userId)) {
        // Only ever the caller's own purchases, whatever the store answered.
        if ('userId' in event && event.userId !== null && event.userId !== actor.userId) continue;
        if ((await events.apply({ ...event, userId: actor.userId } as typeof event)) === 'applied')
          applied += 1;
      }
      return { applied };
    },
  });
}
