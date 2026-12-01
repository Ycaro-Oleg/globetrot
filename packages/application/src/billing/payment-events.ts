import {
  addDays,
  TOP_UP,
  TOP_UP_SMALL,
  TRIP_PASS,
  toLocalDate,
  tripPassValidUntil,
} from '@globetrot/domain';
import type { PaymentIssueKind, Ports, SubscriptionRecord, Transaction } from '../ports';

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
    'users' | 'billing' | 'trips' | 'destinations' | 'unitOfWork' | 'clock' | 'ids'
  >,
) {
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
      const pass = await tx.billing.revokeTripPass(event.paymentId, now);
      // A top-up's credits carry the payment id; a pass's carry `trip-pass:` and the payment id.
      const bought =
        (await tx.billing.findCreditLine(event.paymentId)) ??
        (await tx.billing.findCreditLine(`trip-pass:${event.paymentId}`));
      const userId = pass?.userId ?? bought?.userId ?? null;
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
      if (!pass && removed === 0) return 'recorded';
      await tx.audit.record({
        id: deps.ids.newId(),
        occurredAt: now,
        actor: { kind: 'user', userId },
        action: 'billing.refund',
        entityType: pass ? 'trip' : 'account',
        entityId: pass?.tripId ?? userId,
        metadata: { item: pass ? 'trip-pass' : 'top-up', creditsRemoved: removed },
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

      return deps.unitOfWork.run(async (tx) => {
        if (event.kind === 'subscription') {
          // One subscription per account: a store never replaces a Stripe plan that still runs (ADR-0042).
          const provider = event.record.provider ?? 'stripe';
          if (provider !== 'stripe') {
            const current = await tx.billing.findAccount(userId);
            const running =
              current?.subscription &&
              current.provider === 'stripe' &&
              current.subscription.status !== 'canceled' &&
              current.subscription.currentPeriodEnd > now;
            if (running) return 'duplicate';
          }
          await tx.billing.saveSubscription(userId, event.record, now);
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
          if (event.record.status === 'active') await rewardReferrer(tx, userId, now);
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
