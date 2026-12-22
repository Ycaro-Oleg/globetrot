import type { BillingInterval, PaidPlan, SubscriptionStatus } from '@globetrot/domain';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from './client';
import {
  creditLedger,
  passCredit,
  paymentIssue,
  referral,
  referralCode,
  subscription,
  tripPass,
  user,
} from './schema';

/** PostgreSQL adapter for plans, bought credits and trip passes (packages/application/src/ports.ts, ADR-0019, ADR-0023). */

type Executor = Pick<Database, 'select' | 'insert' | 'update'>;

export function createBillingRepository(executor: Executor) {
  return {
    async findAccount(userId: string) {
      const [account] = await executor
        .select({ signedUpAt: user.createdAt })
        .from(user)
        .where(eq(user.id, userId));
      if (!account) return null;
      const [plan] = await executor
        .select()
        .from(subscription)
        .where(eq(subscription.userId, userId));
      const passes = await executor
        .select({ tripId: tripPass.tripId, validUntil: tripPass.validUntil })
        .from(tripPass)
        .where(and(eq(tripPass.userId, userId), isNull(tripPass.revokedAt)));
      const [ledger] = await executor
        .select({ balance: sql<string>`coalesce(sum(${creditLedger.delta}), 0)` })
        .from(creditLedger)
        .where(eq(creditLedger.userId, userId));
      return {
        signedUpAt: account.signedUpAt,
        subscription: plan
          ? {
              plan: plan.plan as PaidPlan,
              interval: plan.interval as BillingInterval,
              status: plan.status as SubscriptionStatus,
              startedAt: plan.startedAt,
              currentPeriodEnd: plan.currentPeriodEnd,
            }
          : null,
        topUpBalance: Number(ledger?.balance ?? 0),
        passes,
        passCredits: Number(
          (
            await executor
              .select({ n: sql<string>`count(*)` })
              .from(passCredit)
              .where(and(eq(passCredit.userId, userId), isNull(passCredit.usedAt)))
          )[0]?.n ?? 0,
        ),
        provider: plan ? (plan.provider as 'stripe' | 'app_store' | 'play_store') : null,
      };
    },
    async findProviderCustomer(userId: string) {
      const [row] = await executor
        .select({ customer: subscription.providerCustomerId })
        .from(subscription)
        .where(eq(subscription.userId, userId));
      return row?.customer ?? null;
    },
    /** The provider's subscription id while it still renews: `active`, or `past_due` (Stripe still retries). */
    async findRenewingSubscription(userId: string) {
      const [row] = await executor
        .select({ id: subscription.providerSubscriptionId })
        .from(subscription)
        .where(
          and(
            eq(subscription.userId, userId),
            inArray(subscription.status, ['active', 'past_due']),
            // Only Stripe's can be canceled from here; a store subscription is canceled in the store (ADR-0041).
            eq(subscription.provider, 'stripe'),
          ),
        );
      return row?.id ?? null;
    },
    async findUserByProviderSubscription(providerSubscriptionId: string) {
      const [row] = await executor
        .select({ userId: subscription.userId })
        .from(subscription)
        .where(eq(subscription.providerSubscriptionId, providerSubscriptionId));
      return row?.userId ?? null;
    },
    async addCredits(row: {
      readonly id: string;
      readonly userId: string;
      readonly delta: number;
      readonly reason: 'top-up' | 'pip' | 'grant' | 'refund';
      readonly ref: string | null;
      readonly createdAt: Date;
    }) {
      const inserted = await executor
        .insert(creditLedger)
        .values(row)
        .onConflictDoNothing({ target: creditLedger.ref })
        .returning({ id: creditLedger.id });
      return inserted.length > 0;
    },
    async ensureReferralCode(userId: string, candidate: string, at: Date) {
      await executor
        .insert(referralCode)
        .values({ userId, code: candidate, createdAt: at })
        .onConflictDoNothing();
      const [row] = await executor
        .select({ code: referralCode.code })
        .from(referralCode)
        .where(eq(referralCode.userId, userId));
      if (!row) throw new Error('referral code was not stored');
      return row.code;
    },
    async findReferrer(code: string) {
      const [row] = await executor
        .select({ userId: referralCode.userId })
        .from(referralCode)
        .where(eq(referralCode.code, code));
      return row?.userId ?? null;
    },
    async claimReferral(referredUserId: string, referrerUserId: string, at: Date) {
      const rows = await executor
        .insert(referral)
        .values({ referredUserId, referrerUserId, createdAt: at })
        .onConflictDoNothing()
        .returning({ id: referral.referredUserId });
      return rows.length > 0;
    },
    async countReferrals(userId: string) {
      const [row] = await executor
        .select({ n: sql<string>`count(*)` })
        .from(referral)
        .where(eq(referral.referrerUserId, userId));
      return Number(row?.n ?? 0);
    },
    async rewardReferral(referredUserId: string, creditId: string, at: Date) {
      const [row] = await executor
        .update(referral)
        .set({ rewardedAt: at })
        .where(and(eq(referral.referredUserId, referredUserId), isNull(referral.rewardedAt)))
        .returning({ referrer: referral.referrerUserId });
      if (!row) return null;
      await executor
        .insert(passCredit)
        .values({
          id: creditId,
          userId: row.referrer,
          reason: 'referral',
          ref: `referral:${referredUserId}`,
          createdAt: at,
        })
        .onConflictDoNothing({ target: passCredit.ref });
      return row.referrer;
    },
    async useCredit(userId: string, tripId: string, at: Date) {
      const [free] = await executor
        .select({ id: passCredit.id })
        .from(passCredit)
        .where(and(eq(passCredit.userId, userId), isNull(passCredit.usedAt)))
        .orderBy(passCredit.createdAt)
        .limit(1);
      if (!free) return null;
      const [used] = await executor
        .update(passCredit)
        .set({ usedTripId: tripId, usedAt: at })
        .where(and(eq(passCredit.id, free.id), isNull(passCredit.usedAt)))
        .returning({ id: passCredit.id });
      return used?.id ?? null;
    },
    async grantTripPass(row: {
      readonly id: string;
      readonly tripId: string;
      readonly userId: string;
      readonly purchasedAt: Date;
      readonly validUntil: Date;
      readonly providerRef: string;
    }) {
      const inserted = await executor
        .insert(tripPass)
        .values(row)
        .onConflictDoNothing({ target: tripPass.providerRef })
        .returning({ id: tripPass.id });
      return inserted.length > 0;
    },
    async revokeTripPass(providerRef: string, at: Date) {
      const [row] = await executor
        .update(tripPass)
        .set({ revokedAt: at })
        .where(and(eq(tripPass.providerRef, providerRef), isNull(tripPass.revokedAt)))
        .returning({ userId: tripPass.userId, tripId: tripPass.tripId });
      return row ?? null;
    },
    async findCreditLine(ref: string) {
      const [row] = await executor
        .select({ userId: creditLedger.userId, delta: creditLedger.delta })
        .from(creditLedger)
        .where(eq(creditLedger.ref, ref));
      return row ?? null;
    },
    async recordPaymentIssue(row: {
      readonly id: string;
      readonly kind: 'refund' | 'partial-refund' | 'dispute';
      readonly paymentRef: string;
      readonly providerEventId: string;
      readonly createdAt: Date;
    }) {
      const inserted = await executor
        .insert(paymentIssue)
        .values(row)
        .onConflictDoNothing({ target: paymentIssue.providerEventId })
        .returning({ id: paymentIssue.id });
      return inserted.length > 0;
    },
    /** A credit taken back reads as used on no trip: it cannot be used, and its payment cannot grant it again. */
    async revokePassCredit(ref: string, at: Date) {
      const [gone] = await executor
        .update(passCredit)
        .set({ usedAt: at })
        .where(and(eq(passCredit.ref, ref), isNull(passCredit.usedAt)))
        .returning({ id: passCredit.id, userId: passCredit.userId });
      if (gone) return { ...gone, revoked: true };
      const [row] = await executor
        .select({ id: passCredit.id, userId: passCredit.userId })
        .from(passCredit)
        .where(eq(passCredit.ref, ref));
      return row ? { ...row, revoked: false } : null;
    },
    async saveSubscription(
      userId: string,
      record: {
        readonly plan: PaidPlan;
        readonly interval: BillingInterval;
        readonly status: SubscriptionStatus;
        readonly startedAt: Date;
        readonly currentPeriodEnd: Date;
        readonly providerCustomerId: string | null;
        readonly providerSubscriptionId: string | null;
        readonly provider?: 'stripe' | 'app_store' | 'play_store';
      },
      updatedAt: Date,
    ) {
      const row = { ...record, provider: record.provider ?? 'stripe' };
      await executor
        .insert(subscription)
        .values({ userId, ...row, updatedAt })
        .onConflictDoUpdate({ target: subscription.userId, set: { ...row, updatedAt } });
    },
    async grantPassCredit(row: { id: string; userId: string; ref: string; createdAt: Date }) {
      const rows = await executor
        .insert(passCredit)
        .values({ ...row, reason: 'purchase' })
        .onConflictDoNothing()
        .returning({ id: passCredit.id });
      return rows.length > 0;
    },
  };
}

export type BillingRepository = ReturnType<typeof createBillingRepository>;
