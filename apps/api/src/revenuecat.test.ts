import { describe, expect, it } from 'vitest';
import { createRevenueCat, eventsFromSubscriber, planOf, userIdOf } from './revenuecat';

const NOW = new Date('2026-12-01T12:00:00Z');
const later = '2026-12-08T12:00:00Z';
const earlier = '2026-11-20T12:00:00Z';

describe('RevenueCat', () => {
  it('reads the plan from iOS and Google Play product ids', () => {
    expect(planOf('explorer_yearly')).toEqual({ plan: 'explorer', interval: 'year' });
    expect(planOf('voyager:monthly')).toEqual({ plan: 'voyager', interval: 'month' });
    expect(planOf('credits_200')).toBeNull();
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
});
