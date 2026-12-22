import {
  addDays,
  subscriptionGrants,
  TOP_UP,
  TOP_UP_SMALL,
  TRIP_PASS,
  toLocalDate,
  tripPassValidUntil,
} from '@globetrot/domain';
import type { PaymentIssueKind, Ports, SubscriptionRecord, Transaction } from '../ports';
import { planGrants } from './rules';

/**
 * What the payment provider told us, already verified and translated by its adapter (ADR-0019). The adapter
 * reads the subscription's current state from the provider on every event, so applying one is "make ours match
 * theirs": safe to repeat and safe out of order.
 */
export type PaymentEvent =
  | {
      readonly kind: 'subscription';
      /** From the checkout or the subscription's metadata; null to find it by the provider's subscription id. */
      readonly userId: string | null;
      readonly record: SubscriptionRecord;
      /** Whether this period was paid for: false in a store's free trial. When absent, an active plan is a paid one. */
      readonly paid?: boolean;
    }
  | {
      /** The store moved this account's plan to another account (a restore on the same phone, ADR-0042). */
      readonly kind: 'store-plan-moved';
      readonly userId: string;
      /** The id our store subscriptions are kept under. */
      readonly providerSubscriptionId: string;
    }
  | {
      readonly kind: 'top-up';
      readonly userId: string;
      /** Which pack was bought (ADR-0033); the large one when absent. */
      readonly pack?: 'small' | 'large';
      /** The provider's payment id: a top-up is applied once per payment. */
      readonly paymentId: string;
    }
  | {
      readonly kind: 'trip-pass';
      readonly userId: string;
      readonly tripId: string;
      /** The provider's payment id: a pass is granted once per payment. */
      readonly paymentId: string;
    }
  | {
      /** A trip pass bought in a store app: a pass credit to use on any trip, with its Pip credits (ADR-0042). */
      readonly kind: 'pass-credit';
      readonly userId: string;
      readonly paymentId: string;
    }
  | {
      /** Money given back on a one-off payment (#195). Only a full refund changes an entitlement. */
      readonly kind: 'refund';
      /** The provider's payment id, the same one the purchase was granted with. */
      readonly paymentId: string;
      /** Whether everything was refunded (after several partial refunds too). */
      readonly full: boolean;
      /** The provider's event id: each one is applied once. */
      readonly eventId: string;
    }
  | {
      /** The buyer disputed a payment with their bank (#195): recorded for the owner, nothing changes. */
      readonly kind: 'dispute';
      readonly paymentId: string;
      readonly eventId: string;
    };

/** `recorded`: a refund or dispute was recorded for the owner and changed no entitlement. */
export type PaymentOutcome = 'applied' | 'duplicate' | 'unknown-account' | 'recorded';

/** The day the trip ends (the start plus every night), or null while it has no start date. */
export async function tripEndsOn(
  deps: Pick<Ports, 'destinations'>,
  trip: { readonly id: string; readonly startDate: string | null },
): Promise<Date | null> {
  if (!trip.startDate) return null;
  const stops = await deps.destinations.listByTrip(trip.id);
  const nights = stops.reduce((sum, stop) => sum + stop.nights, 0);
  return new Date(`${addDays(toLocalDate(trip.startDate), nights)}T00:00:00.000Z`);
}

/**
 * Records plans, bought credits and trip passes from the provider. Not an operation: no person is acting, the
 * provider is.
 */
export function createPaymentEvents(
  deps: Pick<
    Ports,
    'users' | 'billing' | 'payments' | 'trips' | 'destinations' | 'unitOfWork' | 'clock' | 'ids'
  >,
) {
  /**
   * One plan per account, though Stripe and a store can both report one (ADR-0042): whether this record becomes the
   * account's plan. A plan that keeps charging is never forgotten: when it gives way it is canceled at Stripe first,
   * and if Stripe does not confirm this throws, so the event is delivered again. (A store's plan can only be
   * canceled in the store.)
   */
  async function takesOver(
    userId: string,
    record: SubscriptionRecord,
    now: Date,
  ): Promise<boolean> {
    const account = await deps.billing.findAccount(userId);
    const current = account?.subscription;
    if (!account || !current) return true;
    const fromStripe = (account.provider ?? 'stripe') === 'stripe';

    if ((record.provider ?? 'stripe') !== 'stripe') {
      if (!fromStripe) return true;
      // A store never replaces a Stripe plan that still runs, and an ended store plan replaces nothing.
      if (current.status !== 'canceled' && current.currentPeriodEnd > now) return false;
      if (!subscriptionGrants(record, now)) return false;
      const retrying = await deps.billing.findRenewingSubscription(userId);
      if (retrying) await deps.payments.cancelSubscription({ providerSubscriptionId: retrying });
      return true;
    }

    if (!planGrants(account, now)) return true;
    const id = record.providerSubscriptionId;
    if (id && (await deps.billing.findUserByProviderSubscription(id)) === userId) return true;
    // Late news about another, older subscription while this one runs.
    if (record.status === 'canceled') return false;
    if (!fromStripe && record.status === 'past_due') {
      if (id) await deps.payments.cancelSubscription({ providerSubscriptionId: id });
      return false;
    }
    return true;
  }

  /** A friend's first payment gives whoever referred them a free trip pass, once (ADR-0029). */
  async function rewardReferrer(tx: Transaction, userId: string, now: Date) {
    const referrer = await tx.billing.rewardReferral(userId, deps.ids.newId(), now);
    if (!referrer) return;
    await tx.audit.record({
      id: deps.ids.newId(),
      occurredAt: now,
      actor: { kind: 'user', userId: referrer },
      action: 'billing.referral-reward',
      entityType: 'account',
      entityId: referrer,
      metadata: {},
    });
  }

  /**
   * A refund or a dispute (#195, the owner's rule of 2026-11-27). Every one is recorded for the owner, once per
   * provider event. A full refund also revokes what that payment bought: the trip pass, and the credits it added
   * that are still unspent (never more than the balance, so it never goes below zero). A partial refund and a
   * dispute change nothing until the owner decides otherwise.
   */
  async function settle(
    event: Extract<PaymentEvent, { kind: 'refund' | 'dispute' }>,
  ): Promise<PaymentOutcome> {
    const now = deps.clock.now();
    const kind: PaymentIssueKind =
      event.kind === 'dispute' ? 'dispute' : event.full ? 'refund' : 'partial-refund';
    return deps.unitOfWork.run(async (tx) => {
      const fresh = await tx.billing.recordPaymentIssue({
        id: deps.ids.newId(),
        kind,
        paymentRef: event.paymentId,
        providerEventId: event.eventId,
        createdAt: now,
      });
      if (!fresh) return 'duplicate';
      if (kind !== 'refund') return 'recorded';
      // A pass bought in a store is a credit until it is used; the trip's pass then carries the credit's id.
      const credit = await tx.billing.revokePassCredit(event.paymentId, now);
      const pass = await tx.billing.revokeTripPass(
        credit ? `credit:${credit.id}` : event.paymentId,
        now,
      );
      // A top-up's credits carry the payment id; a pass's carry `trip-pass:` and the payment id.
      const bought =
        (await tx.billing.findCreditLine(event.paymentId)) ??
        (await tx.billing.findCreditLine(`trip-pass:${event.paymentId}`));
      const userId = pass?.userId ?? credit?.userId ?? bought?.userId ?? null;
      // Nothing of ours came from that payment (a plan's invoice, say): recorded only.
      if (!userId) return 'recorded';
      let removed = 0;
      if (bought && bought.delta > 0) {
        const balance = (await tx.billing.findAccount(userId))?.topUpBalance ?? 0;
        const unspent = Math.min(bought.delta, Math.max(0, balance));
        if (
          unspent > 0 &&
          (await tx.billing.addCredits({
            id: deps.ids.newId(),
            userId,
            delta: -unspent,
            reason: 'refund',
            ref: `refund:${event.paymentId}`,
            createdAt: now,
          }))
        ) {
          removed = unspent;
        }
      }
      const passGone = pass !== null || credit?.revoked === true;
      if (!passGone && removed === 0) return 'recorded';
      await tx.audit.record({
        id: deps.ids.newId(),
        occurredAt: now,
        actor: { kind: 'user', userId },
        action: 'billing.refund',
        entityType: pass ? 'trip' : 'account',
        entityId: pass?.tripId ?? userId,
        metadata: { item: passGone ? 'trip-pass' : 'top-up', creditsRemoved: removed },
      });
      return 'applied';
    });
  }

  return {
    async apply(event: PaymentEvent): Promise<PaymentOutcome> {
      if (event.kind === 'refund' || event.kind === 'dispute') return settle(event);
      const now = deps.clock.now();
      const userId =
        event.kind === 'subscription' && event.userId === null
          ? event.record.providerSubscriptionId
            ? await deps.billing.findUserByProviderSubscription(event.record.providerSubscriptionId)
            : null
          : event.userId;
      if (!userId || !(await deps.users.findById(userId))) return 'unknown-account';
      const actor = { kind: 'user' as const, userId };
      if (event.kind === 'subscription' && !(await takesOver(userId, event.record, now))) {
        return 'duplicate';
      }

      return deps.unitOfWork.run(async (tx) => {
        if (event.kind === 'subscription') {
          // The Stripe customer outlives a store plan: old receipts and later one-off payments still find it.
          const providerCustomerId =
            event.record.providerCustomerId ?? (await tx.billing.findProviderCustomer(userId));
          await tx.billing.saveSubscription(userId, { ...event.record, providerCustomerId }, now);
          await tx.audit.record({
            id: deps.ids.newId(),
            occurredAt: now,
            actor,
            action: 'billing.subscription',
            entityType: 'account',
            entityId: userId,
            metadata: {
              plan: event.record.plan,
              interval: event.record.interval,
              status: event.record.status,
            },
          });
          if (event.paid ?? event.record.status === 'active') await rewardReferrer(tx, userId, now);
          return 'applied';
        }
        if (event.kind === 'store-plan-moved') {
          const account = await tx.billing.findAccount(userId);
          const plan = account?.subscription;
          const provider = account?.provider ?? 'stripe';
          if (!plan || provider === 'stripe' || !planGrants(account, now)) return 'duplicate';
          await tx.billing.saveSubscription(
            userId,
            {
              ...plan,
              status: 'canceled',
              currentPeriodEnd: now,
              provider,
              providerCustomerId: await tx.billing.findProviderCustomer(userId),
              providerSubscriptionId: event.providerSubscriptionId,
            },
            now,
          );
          await tx.audit.record({
            id: deps.ids.newId(),
            occurredAt: now,
            actor,
            action: 'billing.subscription',
            entityType: 'account',
            entityId: userId,
            metadata: { plan: plan.plan, interval: plan.interval, status: 'canceled' },
          });
          return 'applied';
        }
        if (event.kind === 'pass-credit') {
          const granted = await tx.billing.grantPassCredit({
            id: deps.ids.newId(),
            userId,
            ref: event.paymentId,
            createdAt: now,
          });
          if (!granted) return 'duplicate';
          await tx.billing.addCredits({
            id: deps.ids.newId(),
            userId,
            delta: TRIP_PASS.credits,
            reason: 'grant',
            ref: `trip-pass:${event.paymentId}`,
            createdAt: now,
          });
          await tx.audit.record({
            id: deps.ids.newId(),
            occurredAt: now,
            actor,
            action: 'billing.pass-credit',
            entityType: 'account',
            entityId: userId,
            metadata: { credits: TRIP_PASS.credits },
          });
          await rewardReferrer(tx, userId, now);
          return 'applied';
        }
        if (event.kind === 'trip-pass') {
          const trip = await tx.trips.findById(event.tripId);
          // A pass is for the buyer's own trip; anything else is not applied (and not revealed).
          if (!trip || trip.ownerId !== userId) return 'unknown-account';
          const validUntil = tripPassValidUntil(now, await tripEndsOn(deps, trip));
          const granted = await tx.billing.grantTripPass({
            id: deps.ids.newId(),
            tripId: trip.id,
            userId,
            purchasedAt: now,
            validUntil,
            providerRef: event.paymentId,
          });
          if (!granted) return 'duplicate';
          // The pass also brings Pip credits (ADR-0033), tied to the same payment so a retry adds nothing twice.
          await tx.billing.addCredits({
            id: deps.ids.newId(),
            userId,
            delta: TRIP_PASS.credits,
            reason: 'grant',
            ref: `trip-pass:${event.paymentId}`,
            createdAt: now,
          });
          await tx.audit.record({
            id: deps.ids.newId(),
            occurredAt: now,
            actor,
            action: 'billing.trip-pass',
            entityType: 'trip',
            entityId: trip.id,
            metadata: {
              validUntil: validUntil.toISOString().slice(0, 10),
              credits: TRIP_PASS.credits,
            },
          });
          await rewardReferrer(tx, userId, now);
          return 'applied';
        }
        const credits = event.pack === 'small' ? TOP_UP_SMALL.credits : TOP_UP.credits;
        const added = await tx.billing.addCredits({
          id: deps.ids.newId(),
          userId,
          delta: credits,
          reason: 'top-up',
          ref: event.paymentId,
          createdAt: now,
        });
        if (!added) return 'duplicate';
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'billing.top-up',
          entityType: 'account',
          entityId: userId,
          metadata: { credits },
        });
        return 'applied';
      });
    },
  };
}

export type PaymentEvents = ReturnType<typeof createPaymentEvents>;
