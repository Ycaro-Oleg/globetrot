import type { PaymentEvent } from '@globetrot/application';
import { PAYMENT_GRACE_DAYS } from '@globetrot/domain';
import { describe, expect, it } from 'vitest';
import {
  createRevenueCat,
  eventsFromSubscriber,
  planOf,
  userIdOf,
  type Subscriber,
} from './revenuecat';

const NOW = new Date('2026-12-01T12:00:00Z');
const later = '2026-12-08T12:00:00Z';
const earlier = '2026-11-20T12:00:00Z';

describe('RevenueCat', () => {
  it('reads the plan from iOS and Google Play product ids', () => {
    expect(planOf('explorer_yearly')).toEqual({ plan: 'explorer', interval: 'year' });
    expect(planOf('voyager:monthly')).toEqual({ plan: 'voyager', interval: 'month' });
    expect(planOf('credits_200')).toBeNull();
  });

  it('reads a Google Play plan from the product and its base plan, as the subscriber JSON names them', () => {
    expect(planOf('explorer', 'monthly')).toEqual({ plan: 'explorer', interval: 'month' });
    expect(planOf('voyager', 'yearly')).toEqual({ plan: 'voyager', interval: 'year' });
    expect(planOf('explorer_yearly', 'base')).toEqual({ plan: 'explorer', interval: 'year' });
    expect(planOf('explorer', null)).toBeNull();
  });

  it('turns a running store trial into an active plan charged by the store', () => {
    const [event] = eventsFromSubscriber(
      'u-ana',
      {
        subscriptions: {
          'explorer:yearly': {
            store: 'play_store',
            purchase_date: '2026-12-01T10:00:00Z',
            expires_date: later,
            unsubscribe_detected_at: null,
            billing_issues_detected_at: null,
          },
        },
      },
      NOW,
    );
    expect(event).toMatchObject({
      kind: 'subscription',
      userId: 'u-ana',
      record: { plan: 'explorer', interval: 'year', status: 'active', provider: 'play_store' },
    });
  });

  it('marks a cancelled or expired one canceled, prefers a running Voyager, and maps one-time purchases', () => {
    const events = eventsFromSubscriber(
      'u-ana',
      {
        subscriptions: {
          explorer_monthly: {
            store: 'app_store',
            purchase_date: earlier,
            expires_date: earlier,
            unsubscribe_detected_at: null,
            billing_issues_detected_at: null,
          },
          voyager_monthly: {
            store: 'app_store',
            purchase_date: earlier,
            expires_date: later,
            unsubscribe_detected_at: '2026-11-30T00:00:00Z',
            billing_issues_detected_at: null,
          },
        },
        non_subscriptions: {
          credits_50: [{ id: 'rc1', store_transaction_id: 'gpa.1', purchase_date: earlier }],
          trip_pass: [{ id: 'rc2', purchase_date: earlier }],
        },
      },
      NOW,
    );
    expect(events[0]).toMatchObject({
      record: { plan: 'voyager', status: 'canceled', provider: 'app_store' },
    });
    expect(events.slice(1)).toEqual([
      { kind: 'top-up', userId: 'u-ana', pack: 'small', paymentId: 'rc:gpa.1' },
      { kind: 'pass-credit', userId: 'u-ana', paymentId: 'rc:rc2' },
    ]);
  });

  it('skips anonymous ids for an alias that is ours', () => {
    expect(
      userIdOf({ app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc', 'u-ana'] }),
    ).toBe('u-ana');
    expect(userIdOf({ app_user_id: '$RCAnonymousID:abc' })).toBeNull();
  });

  it('refuses a webhook without the shared secret and applies the subscriber on a good one', async () => {
    const applied: unknown[] = [];
    const rc = createRevenueCat(
      { secretKey: 'sk_test', webhookAuth: 'a-long-shared-secret' },
      {
        clock: { now: () => NOW },
        fetch: (async (url: string, init: RequestInit) => {
          expect(url).toBe('https://api.revenuecat.com/v1/subscribers/u-ana');
          expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk_test');
          return new Response(
            JSON.stringify({
              subscriber: {
                non_subscriptions: { credits_200: [{ id: 'x', purchase_date: earlier }] },
              },
            }),
          );
        }) as typeof fetch,
      },
    );
    const events = { apply: async (e: unknown) => (applied.push(e), 'applied' as const) };
    expect(await rc.handle('wrong', { event: { app_user_id: 'u-ana' } }, events)).toBe(401);
    expect(
      await rc.handle('a-long-shared-secret', { event: { app_user_id: 'u-ana' } }, events),
    ).toBe(200);
    expect(applied).toEqual([
      { kind: 'top-up', userId: 'u-ana', pack: 'large', paymentId: 'rc:x' },
    ]);
  });

  describe('a Google Play subscriber, as RevenueCat answers it', () => {
    /** The shape of the REST API v1 docs and of purchases-android's `Responses.kt` fixture. */
    const play = (patch: Record<string, unknown> = {}, productId = 'explorer') =>
      ({
        entitlements: {},
        first_seen: '2026-11-01T10:00:00Z',
        management_url: 'https://play.google.com/store/account/subscriptions',
        non_subscriptions: {},
        original_app_user_id: 'u-ana',
        other_purchases: {},
        subscriptions: {
          [productId]: {
            auto_resume_date: null,
            billing_issues_detected_at: null,
            display_name: null,
            expires_date: later,
            grace_period_expires_date: null,
            is_sandbox: false,
            management_url: 'https://play.google.com/store/account/subscriptions',
            original_purchase_date: '2026-11-01T10:00:00Z',
            ownership_type: 'PURCHASED',
            period_type: 'normal',
            price: { amount: 14.9, currency: 'BRL' },
            product_plan_identifier: 'monthly',
            purchase_date: '2026-11-08T10:00:00Z',
            refunded_at: null,
            store: 'play_store',
            store_transaction_id: 'GPA.3394-7009-4518-41945..0',
            unsubscribe_detected_at: null,
            ...patch,
          },
        },
      }) as unknown as Subscriber;
    const plan = (subscriber: Subscriber) => {
      const [event] = eventsFromSubscriber('u-ana', subscriber, NOW);
      if (event?.kind !== 'subscription') throw new Error('no subscription');
      return event;
    };
    /** The last moment the plan is granted: three days after a period that failed to renew. */
    const access = (subscriber: Subscriber) => {
      const { record } = plan(subscriber);
      const grace = record.status === 'past_due' ? PAYMENT_GRACE_DAYS * 86_400_000 : 0;
      return new Date(record.currentPeriodEnd.getTime() + grace).toISOString();
    };

    it('gives a paying subscriber the plan', () => {
      expect(plan(play())).toMatchObject({
        paid: true,
        record: {
          plan: 'explorer',
          interval: 'month',
          status: 'active',
          provider: 'play_store',
          providerSubscriptionId: 'rc:u-ana',
        },
      });
    });

    it('a free trial is active but not paid, and neither is a refunded period', () => {
      expect(plan(play({ period_type: 'trial' }))).toMatchObject({
        paid: false,
        record: { status: 'active' },
      });
      expect(plan(play({ refunded_at: earlier })).paid).toBe(false);
      // Paid, with the renewal turned off: still a payment.
      expect(plan(play({ unsubscribe_detected_at: earlier }))).toMatchObject({
        paid: true,
        record: { status: 'canceled' },
      });
    });

    it('keeps the plan three days after a renewal that failed', () => {
      const ended = '2026-11-30T12:00:00Z';
      const failed = play({ expires_date: ended, billing_issues_detected_at: ended });
      expect(plan(failed)).toMatchObject({ paid: false, record: { status: 'past_due' } });
      expect(access(failed)).toBe('2026-12-03T12:00:00.000Z');
      // The same when Google extended the period to the end of its own three days of grace.
      const extended = play({
        expires_date: '2026-12-03T12:00:00Z',
        grace_period_expires_date: '2026-12-03T12:00:00Z',
        billing_issues_detected_at: ended,
      });
      expect(plan(extended).record.status).toBe('past_due');
      expect(access(extended)).toBe('2026-12-03T12:00:00.000Z');
    });

    it('never ends the plan before the store does, when its grace is longer', () => {
      const longer = play({
        expires_date: '2026-11-30T12:00:00Z',
        grace_period_expires_date: '2026-12-07T12:00:00Z',
        billing_issues_detected_at: '2026-11-30T12:00:00Z',
      });
      expect(access(longer)).toBe('2026-12-07T12:00:00.000Z');
    });

    it('waits for a renewal Google has not reported yet, but not for one that will not come', () => {
      const ended = '2026-12-01T10:00:00Z';
      expect(plan(play({ expires_date: ended })).record.status).toBe('past_due');
      for (const over of [
        { unsubscribe_detected_at: earlier },
        { refunded_at: ended },
        { auto_resume_date: '2027-01-01T10:00:00Z' },
        { period_type: 'prepaid' },
      ]) {
        expect(plan(play({ expires_date: ended, ...over })).record.status).toBe('canceled');
      }
      expect(plan(play({ expires_date: earlier })).record.status).toBe('canceled');
    });

    it('prefers a plan that is paid up over a better one in its grace', () => {
      const both = play();
      const voyager = play({ expires_date: '2026-12-01T10:00:00Z' }, 'voyager');
      expect(
        plan({ subscriptions: { ...voyager.subscriptions, ...both.subscriptions } }).record.plan,
      ).toBe('explorer');
    });
  });

  describe('webhook events', () => {
    const SECRET = 'a-long-shared-secret';
    /** RevenueCat with these subscribers, and an application that notes what it was told. */
    function service(subscribers: Record<string, unknown>) {
      const applied: PaymentEvent[] = [];
      const asked: string[] = [];
      const rc = createRevenueCat(
        { secretKey: 'sk_test', webhookAuth: SECRET },
        {
          clock: { now: () => NOW },
          fetch: (async (url: string) => {
            const id = decodeURIComponent(url.split('/').at(-1)!);
            asked.push(id);
            return new Response(JSON.stringify({ subscriber: subscribers[id] ?? {} }));
          }) as typeof fetch,
        },
      );
      const events = {
        apply: async (event: PaymentEvent) => (applied.push(event), 'applied' as const),
      };
      return {
        applied,
        asked,
        send: (event: Record<string, unknown>) => rc.handle(SECRET, { event }, events),
      };
    }
    const running = {
      subscriptions: {
        explorer: {
          store: 'play_store',
          product_plan_identifier: 'monthly',
          period_type: 'normal',
          purchase_date: earlier,
          expires_date: later,
          unsubscribe_detected_at: null,
          billing_issues_detected_at: null,
        },
      },
    };

    it('syncs both sides of a transfer, and ends the plan of the account it left', async () => {
      const { applied, asked, send } = service({ 'u-bruno': running });
      expect(
        await send({
          type: 'TRANSFER',
          id: 'CD489E0E-5D52-4E03-966B-A7F17788E432',
          store: 'PLAY_STORE',
          transferred_from: ['$RCAnonymousID:abc', 'u-ana'],
          transferred_to: ['u-bruno'],
        }),
      ).toBe(200);
      expect(asked).toEqual(['u-ana', 'u-bruno']);
      expect(applied).toEqual([
        { kind: 'store-plan-moved', userId: 'u-ana', providerSubscriptionId: 'rc:u-ana' },
        expect.objectContaining({ kind: 'subscription', userId: 'u-bruno' }),
      ]);
    });

    it('takes back a refunded one-time purchase, by the store’s transaction id', async () => {
      // Once refunded, the purchase is no longer in the subscriber's `non_subscriptions`.
      const { applied, send } = service({ 'u-ana': { non_subscriptions: {} } });
      const refund = {
        type: 'CANCELLATION',
        id: 'evt-1',
        app_user_id: 'u-ana',
        cancel_reason: 'CUSTOMER_SUPPORT',
        product_id: 'credits_200',
        transaction_id: 'GPA.3309-9122-6177-45730',
        price: -2.99,
        store: 'PLAY_STORE',
      };
      expect(await send(refund)).toBe(200);
      expect(applied).toEqual([
        {
          kind: 'refund',
          paymentId: 'rc:GPA.3309-9122-6177-45730',
          full: true,
          eventId: 'rc:evt-1',
        },
      ]);
    });

    it('lets a refunded or cancelled plan follow the subscriber’s state instead', async () => {
      const { applied, send } = service({ 'u-ana': running });
      await send({
        type: 'CANCELLATION',
        id: 'evt-2',
        app_user_id: 'u-ana',
        cancel_reason: 'CUSTOMER_SUPPORT',
        product_id: 'explorer:monthly',
        transaction_id: 'GPA.1',
      });
      expect(applied.map((event) => event.kind)).toEqual(['subscription']);
    });
  });
});
