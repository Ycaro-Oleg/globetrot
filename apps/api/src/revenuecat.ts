/**
 * Store purchases in the apps, through RevenueCat (ADR-0041). The app logs in to RevenueCat with our user id;
 * RevenueCat calls the webhook (trusted by a shared secret in `Authorization`), and on every event, and when the
 * app asks to sync, we read the subscriber's current state from RevenueCat's REST API and make ours match it:
 * safe to repeat and safe out of order, like the Stripe adapter.
 *
 * Product ids (set up by the owner in the stores, mirrored in RevenueCat):
 * - subscriptions `explorer_monthly`, `explorer_yearly`, `voyager_monthly`, `voyager_yearly` (on Google Play the
 *   subscription and base plan read `explorer:monthly`, and so on), with the store's 7-day free trial;
 * - one-time `credits_200`, `credits_50`, `trip_pass`.
 */
import { timingSafeEqual } from 'node:crypto';
import type {
  PaymentEvent,
  PaymentEvents,
  StoreBillingPort,
  SubscriptionRecord,
} from '@globetrot/application';

export interface RevenueCatConfig {
  /** RevenueCat's secret API key (`sk_…`), for reading subscribers. */
  readonly secretKey: string;
  /** The value RevenueCat sends in `Authorization` with every webhook call. */
  readonly webhookAuth: string;
}

const API = 'https://api.revenuecat.com/v1/subscribers/';

interface Subscription {
  readonly store: string;
  readonly purchase_date: string;
  readonly original_purchase_date?: string;
  readonly expires_date: string | null;
  readonly unsubscribe_detected_at: string | null;
  readonly billing_issues_detected_at: string | null;
  readonly store_transaction_id?: string;
}

interface Transaction {
  readonly id: string;
  readonly store_transaction_id?: string;
  readonly purchase_date: string;
}

export interface Subscriber {
  readonly subscriptions?: Record<string, Subscription>;
  readonly non_subscriptions?: Record<string, Transaction[]>;
}

/** `explorer_monthly`, `explorer:monthly` or `explorer_monthly:base` → the plan and interval, or null. */
export function planOf(
  productId: string,
): { plan: 'explorer' | 'voyager'; interval: 'month' | 'year' } | null {
  const [name, period] = productId.toLowerCase().split(/[:_.]/);
  if (name !== 'explorer' && name !== 'voyager') return null;
  if (period === 'monthly' || period === 'month') return { plan: name, interval: 'month' };
  if (period === 'yearly' || period === 'annual' || period === 'year')
    return { plan: name, interval: 'year' };
  return null;
}

const providerOf = (store: string): 'app_store' | 'play_store' | null =>
  store === 'app_store' ? 'app_store' : store === 'play_store' ? 'play_store' : null;

/**
 * What to apply for one subscriber: the subscription that runs longest (Voyager first when both run), and every
 * one-time purchase (each applied once, by its transaction id).
 */
export function eventsFromSubscriber(
  userId: string,
  subscriber: Subscriber,
  now: Date,
): PaymentEvent[] {
  const events: PaymentEvent[] = [];
  const candidates = Object.entries(subscriber.subscriptions ?? {})
    .map(([productId, sub]) => ({
      productId,
      sub,
      plan: planOf(productId),
      provider: providerOf(sub.store),
    }))
    .filter((c) => c.plan && c.provider && c.sub.expires_date)
    .sort((a, b) => {
      const running = (x: typeof a) => Date.parse(x.sub.expires_date!) > now.getTime();
      if (running(a) !== running(b)) return running(a) ? -1 : 1;
      if (a.plan!.plan !== b.plan!.plan) return a.plan!.plan === 'voyager' ? -1 : 1;
      return Date.parse(b.sub.expires_date!) - Date.parse(a.sub.expires_date!);
    });
  const best = candidates[0];
  if (best?.plan && best.provider) {
    const end = new Date(best.sub.expires_date!);
    const record: SubscriptionRecord = {
      plan: best.plan.plan,
      interval: best.plan.interval,
      status:
        end <= now || best.sub.unsubscribe_detected_at
          ? 'canceled'
          : best.sub.billing_issues_detected_at
            ? 'past_due'
            : 'active',
      startedAt: new Date(best.sub.original_purchase_date ?? best.sub.purchase_date),
      currentPeriodEnd: end,
      providerCustomerId: null,
      providerSubscriptionId: `rc:${userId}`,
      provider: best.provider,
    };
    events.push({ kind: 'subscription', userId, record });
  }
  for (const [productId, purchases] of Object.entries(subscriber.non_subscriptions ?? {})) {
    for (const purchase of purchases) {
      const paymentId = `rc:${purchase.store_transaction_id ?? purchase.id}`;
      const id = productId.toLowerCase();
      if (id.startsWith('credits_200'))
        events.push({ kind: 'top-up', userId, pack: 'large', paymentId });
      else if (id.startsWith('credits_50'))
        events.push({ kind: 'top-up', userId, pack: 'small', paymentId });
      else if (id.startsWith('trip_pass')) events.push({ kind: 'pass-credit', userId, paymentId });
    }
  }
  return events;
}

/** Our user id from a webhook event: the app logs in with it; anonymous ids are skipped for an alias that is ours. */
export function userIdOf(event: { app_user_id?: unknown; aliases?: unknown }): string | null {
  const ids = [event.app_user_id, ...(Array.isArray(event.aliases) ? event.aliases : [])].filter(
    (id): id is string => typeof id === 'string',
  );
  return ids.find((id) => !id.startsWith('$RCAnonymousID')) ?? null;
}

export function createRevenueCat(
  config: RevenueCatConfig,
  options: { readonly fetch?: typeof fetch | undefined; readonly clock?: { now(): Date } } = {},
) {
  const send = options.fetch ?? fetch;
  const now = () => options.clock?.now() ?? new Date();

  async function subscriber(userId: string): Promise<Subscriber> {
    const response = await send(`${API}${encodeURIComponent(userId)}`, {
      headers: { authorization: `Bearer ${config.secretKey}`, accept: 'application/json' },
    });
    if (!response.ok) {
      throw Object.assign(new Error('RevenueCat refused the request'), {
        code: `REVENUECAT_${response.status}`,
      });
    }
    return ((await response.json()) as { subscriber?: Subscriber }).subscriber ?? {};
  }

  const store: StoreBillingPort = {
    async eventsFor(userId) {
      return eventsFromSubscriber(userId, await subscriber(userId), now());
    },
  };

  return {
    store,
    /** The webhook: 401 without the shared secret; otherwise applies the subscriber's state and answers 200. */
    async handle(
      authorization: string | null,
      body: unknown,
      events: PaymentEvents,
    ): Promise<200 | 401 | 500> {
      const given = Buffer.from(authorization ?? '');
      const expected = Buffer.from(config.webhookAuth);
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return 401;
      const event = (body as { event?: Record<string, unknown> } | null)?.event ?? {};
      const userId = userIdOf(event);
      // Nothing of ours (a test event, a purchase before sign-in): acknowledged so RevenueCat stops retrying.
      if (!userId) return 200;
      try {
        for (const change of await store.eventsFor(userId)) await events.apply(change);
        return 200;
      } catch (error) {
        console.error(
          `revenuecat webhook failed (${(error as { code?: string }).code ?? 'error'})`,
        );
        return 500;
      }
    },
  };
}

export type RevenueCat = ReturnType<typeof createRevenueCat>;
