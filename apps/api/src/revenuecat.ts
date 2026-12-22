/**
 * Store purchases in the apps, through RevenueCat (ADR-0042). The app logs in to RevenueCat with our user id;
 * RevenueCat calls the webhook (trusted by a shared secret in `Authorization`), and on every event, and when the
 * app asks to sync, we read the subscriber's current state from RevenueCat's REST API and make ours match it:
 * safe to repeat and safe out of order, like the Stripe adapter.
 *
 * Product ids (set up by the owner in the stores, mirrored in RevenueCat):
 * - subscriptions `explorer_monthly`, `explorer_yearly`, `voyager_monthly`, `voyager_yearly`, with the store's 7-day
 *   free trial. On Google Play they are the subscriptions `explorer` and `voyager` with base plans `monthly` and
 *   `yearly`: a webhook event names `explorer:monthly`, while the subscriber lists `explorer` and gives the base plan
 *   apart, in `product_plan_identifier`
 *   (https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields);
 * - one-time `credits_200`, `credits_50`, `trip_pass`. A refunded one leaves the subscriber's `non_subscriptions`, so
 *   only the webhook event says it was refunded.
 */
import { timingSafeEqual } from 'node:crypto';
import type {
  PaymentEvent,
  PaymentEvents,
  StoreBillingPort,
  SubscriptionRecord,
} from '@globetrot/application';
import { PAYMENT_GRACE_DAYS, type SubscriptionStatus } from '@globetrot/domain';

export interface RevenueCatConfig {
  /** RevenueCat's secret API key (`sk_…`), for reading subscribers. */
  readonly secretKey: string;
  /** The value RevenueCat sends in `Authorization` with every webhook call. */
  readonly webhookAuth: string;
}

const API = 'https://api.revenuecat.com/v1/subscribers/';

interface Subscription {
  readonly store: string;
  /** Google Play's base plan (`monthly`); absent for the App Store. */
  readonly product_plan_identifier?: string | null;
  /** `normal`, `trial`, `intro`, `prepaid` or `promotional`. */
  readonly period_type?: string;
  readonly purchase_date: string;
  readonly original_purchase_date?: string;
  readonly expires_date: string | null;
  /** While the store retries a failed renewal, when its own grace ends. */
  readonly grace_period_expires_date?: string | null;
  /** A paused Google Play subscription: when it starts again. */
  readonly auto_resume_date?: string | null;
  readonly unsubscribe_detected_at: string | null;
  readonly billing_issues_detected_at: string | null;
  readonly refunded_at?: string | null;
}

interface Transaction {
  readonly id: string;
  /** The store's own id, the one webhook events name; a number for some App Store purchases. */
  readonly store_transaction_id?: string | number;
  readonly purchase_date: string;
}

export interface Subscriber {
  readonly subscriptions?: Record<string, Subscription>;
  readonly non_subscriptions?: Record<string, Transaction[]>;
}

const INTERVALS: Readonly<Record<string, 'month' | 'year'>> = {
  monthly: 'month',
  month: 'month',
  yearly: 'year',
  annual: 'year',
  year: 'year',
};

/** `explorer_monthly`, `explorer:monthly`, or `explorer` with the base plan `monthly` → the plan and interval. */
export function planOf(
  productId: string,
  basePlan?: string | null,
): { plan: 'explorer' | 'voyager'; interval: 'month' | 'year' } | null {
  const [name, ...rest] = `${productId}:${basePlan ?? ''}`.toLowerCase().split(/[:_.]/);
  if (name !== 'explorer' && name !== 'voyager') return null;
  const interval = rest.map((part) => INTERVALS[part]).find(Boolean);
  return interval ? { plan: name, interval } : null;
}

/** What a one-time product gives, or null for anything else. */
function oneTimeOf(productId: string): 'large' | 'small' | 'pass' | null {
  const id = productId.toLowerCase();
  if (id.startsWith('credits_200')) return 'large';
  if (id.startsWith('credits_50')) return 'small';
  return id.startsWith('trip_pass') ? 'pass' : null;
}

/** Our reference for a store payment: grants and refunds of the same purchase must agree on it. */
const paymentRef = (transactionId: string | number) => `rc:${transactionId}`;
const subscriptionRef = (userId: string) => `rc:${userId}`;

const providerOf = (store: string): 'app_store' | 'play_store' | null =>
  store === 'app_store' ? 'app_store' : store === 'play_store' ? 'play_store' : null;

const GRACE_MS = PAYMENT_GRACE_DAYS * 86_400_000;

/**
 * The period's status and paid-up end. A renewal that failed keeps the plan for `PAYMENT_GRACE_DAYS` (the domain adds
 * them to a `past_due` period), and never less than the store's own grace. A period that just ended and still renews
 * counts the same: Google can take hours to report the renewal
 * (https://www.revenuecat.com/docs/customers/google-play-renewal-extensions).
 */
function periodOf(sub: Subscription, now: Date): { status: SubscriptionStatus; end: Date } {
  const expires = Date.parse(sub.expires_date!);
  const failedAt = sub.billing_issues_detected_at
    ? Date.parse(sub.billing_issues_detected_at)
    : null;
  const comesBack =
    !sub.unsubscribe_detected_at && !sub.auto_resume_date && sub.period_type !== 'prepaid';
  if (!sub.refunded_at && (failedAt !== null || (expires <= now.getTime() && comesBack))) {
    const storeGrace = sub.grace_period_expires_date
      ? Date.parse(sub.grace_period_expires_date)
      : 0;
    // In its grace Google moves the expiry to the grace's end: what was paid for ended when the renewal failed.
    const extended = failedAt !== null && storeGrace > 0 && expires >= storeGrace;
    const paidUntil = extended ? Math.min(failedAt, expires) : expires;
    const until = Math.max(paidUntil + GRACE_MS, storeGrace);
    if (until > now.getTime()) return { status: 'past_due', end: new Date(until - GRACE_MS) };
  }
  const over = expires <= now.getTime() || Boolean(sub.unsubscribe_detected_at);
  return { status: over ? 'canceled' : 'active', end: new Date(expires) };
}

/**
 * What to apply for one subscriber: the subscription that matters most (paid up before in its grace, then Voyager,
 * then the one that runs longest), and every one-time purchase (each applied once, by its transaction id).
 */
export function eventsFromSubscriber(
  userId: string,
  subscriber: Subscriber,
  now: Date,
): PaymentEvent[] {
  const events: PaymentEvent[] = [];
  const candidates = Object.entries(subscriber.subscriptions ?? {})
    .flatMap(([productId, sub]) => {
      const plan = planOf(productId, sub.product_plan_identifier);
      const provider = providerOf(sub.store);
      if (!plan || !provider || !sub.expires_date) return [];
      const period = periodOf(sub, now);
      const rank = period.status === 'past_due' ? 1 : period.end > now ? 2 : 0;
      return [{ ...plan, provider, sub, period, rank }];
    })
    .sort((a, b) => {
      if (a.rank !== b.rank) return b.rank - a.rank;
      if (a.plan !== b.plan) return a.plan === 'voyager' ? -1 : 1;
      return b.period.end.getTime() - a.period.end.getTime();
    });
  const best = candidates[0];
  if (best) {
    const record: SubscriptionRecord = {
      plan: best.plan,
      interval: best.interval,
      status: best.period.status,
      startedAt: new Date(best.sub.original_purchase_date ?? best.sub.purchase_date),
      currentPeriodEnd: best.period.end,
      providerCustomerId: null,
      providerSubscriptionId: subscriptionRef(userId),
      provider: best.provider,
    };
    const paid = best.rank === 2 && best.sub.period_type !== 'trial' && !best.sub.refunded_at;
    events.push({ kind: 'subscription', userId, record, paid });
  }
  for (const [productId, purchases] of Object.entries(subscriber.non_subscriptions ?? {})) {
    const item = oneTimeOf(productId);
    if (!item) continue;
    for (const purchase of purchases) {
      const paymentId = paymentRef(purchase.store_transaction_id ?? purchase.id);
      events.push(
        item === 'pass'
          ? { kind: 'pass-credit', userId, paymentId }
          : { kind: 'top-up', userId, pack: item, paymentId },
      );
    }
  }
  return events;
}

const isOurs = (id: unknown): id is string =>
  typeof id === 'string' && id !== '' && !id.startsWith('$RCAnonymousID');
const oursIn = (ids: unknown) => (Array.isArray(ids) ? ids.filter(isOurs) : []);

/** Our user id from a webhook event: the app logs in with it; anonymous ids are skipped for an alias that is ours. */
export function userIdOf(event: { app_user_id?: unknown; aliases?: unknown }): string | null {
  return [event.app_user_id, ...oursIn(event.aliases)].find(isOurs) ?? null;
}

/** A refunded credit pack or trip pass. One-time purchases do not renew, so their only cancellation is a refund. */
function refundOf(event: Record<string, unknown>): PaymentEvent | null {
  if (event.type !== 'CANCELLATION' || typeof event.product_id !== 'string') return null;
  const transaction = event.transaction_id;
  if (!oneTimeOf(event.product_id) || !transaction) return null;
  const paymentId = paymentRef(String(transaction));
  // Applied once per event; the payment itself stands in for an event without an id.
  const eventId = typeof event.id === 'string' ? `rc:${event.id}` : paymentId;
  return { kind: 'refund', paymentId, full: true, eventId };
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
      signal: AbortSignal.timeout(15_000),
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
      // A transfer names the accounts on each side instead of one. Those with nothing of ours (a test event, a
      // purchase before sign-in) are acknowledged so RevenueCat stops retrying.
      const moved = event.type === 'TRANSFER';
      const userId = userIdOf(event);
      const to = moved ? oursIn(event.transferred_to) : userId ? [userId] : [];
      const from = moved ? oursIn(event.transferred_from).filter((id) => !to.includes(id)) : [];
      try {
        for (const id of [...from, ...to]) {
          const changes = await store.eventsFor(id);
          // Only here does an empty answer mean the plan is gone: RevenueCat says it moved to someone else.
          if (from.includes(id) && !changes.some((change) => change.kind === 'subscription')) {
            await events.apply({
              kind: 'store-plan-moved',
              userId: id,
              providerSubscriptionId: subscriptionRef(id),
            });
          }
          for (const change of changes) await events.apply(change);
        }
        const refund = refundOf(event);
        if (refund) await events.apply(refund);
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
