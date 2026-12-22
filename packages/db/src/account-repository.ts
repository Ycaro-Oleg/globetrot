import { normalizeEmail } from '@globetrot/domain';
import { and, asc, count, desc, eq, inArray, ne, or } from 'drizzle-orm';
import type { Database } from './client';
import {
  account,
  accountNotice,
  accountOrigin,
  aiProposal,
  aiReport,
  aiUsage,
  auditEvent,
  checklistItem,
  commentLike,
  communityProfile,
  creditLedger,
  destination,
  expense,
  follow,
  inboundAddress,
  interestListEntry,
  mediaAsset,
  milesBalance,
  mute,
  passCredit,
  pinConnection,
  post,
  postComment,
  postLike,
  postReport,
  postSave,
  pushToken,
  referral,
  referralCode,
  savingsCheckin,
  session,
  subscription,
  trip,
  tripInvite,
  tripMember,
  tripMiles,
  tripPass,
  tripPersonMoney,
  tripPlace,
  tripSavings,
  tripShare,
  tripStamp,
  departureNotice,
  departureStep,
  user,
  userPreference,
  visa,
  weeklyNotice,
} from './schema';

/**
 * The whole account, for the person's own export (LGPD/GDPR) and for deleting it. Every column is named on
 * purpose: password hashes, OAuth and session tokens, link secrets and payment references are never selected,
 * and other people appear only by handle.
 */

type Executor = Pick<Database, 'select' | 'delete' | 'insert'>;

/**
 * What the export does with each table: where the person's rows go, or why the table stays out. The person's own
 * rows are exported wherever they are, their place, money and check-ins on someone else's trip too; another
 * person's data and secrets never are. `account-repository.test.ts` fails while a table is missing here, so a
 * table added later cannot be left out of the export by accident.
 */
export const EXPORT_COVERAGE = {
  exported: {
    user: 'account: name, email, picture, sign-up date',
    account:
      'account.signIn: the provider of each sign-in method, never a password hash or OAuth token',
    session: 'account.sessions: when, from which address and browser; never the token',
    account_origin: 'account.origin: the campaign tags, referring site and first page at sign-up',
    push_token: 'account.notificationDevices: platform and date; never the token',
    user_preference: 'preferences',
    trip: 'trips: the trips the person owns',
    destination: 'trips[].stops',
    expense:
      'trips[].expenses (each with its stop, `destinationId`, or null for the whole trip; a payer other than the person reads "someone-else"), and paidCosts: costs the person paid on other people’s trips',
    trip_savings: 'trips[].savings',
    checklist_item: 'trips[].checklist',
    trip_place: 'trips[].dayPlaces',
    pin_connection: 'trips[].connections: the plans B and links drawn between the trip’s stops',
    trip_stamp: 'trips[].stamps',
    departure_step: 'trips[].departureSteps',
    departure_notice: 'trips[].departureEmails: the steps written about by email',
    trip_share: 'trips[].share: whether it shows amounts; never the slug, the link’s secret',
    trip_invite: 'trips[].invites: role and dates; never the token’s hash',
    trip_member:
      'memberships: the person’s own place on other people’s trips; never the other members',
    trip_person_money: 'tripMoney: the person’s own part and savings on each trip',
    savings_checkin: 'savingsCheckins: the person’s own',
    miles_balance: 'miles.balances',
    trip_miles: 'miles.onTrips: the person’s own',
    visa: 'visas',
    community_profile: 'community.handle and joinedAt',
    post: 'community.posts',
    post_comment: 'community.comments',
    post_like: 'community.likes',
    comment_like: 'community.commentLikes',
    post_save: 'community.saves',
    follow: 'community.follows: by handle',
    mute: 'community.mutes: by handle',
    post_report: 'community.reports: the person’s own',
    media_asset: 'media',
    ai_proposal: 'pipProposals',
    ai_report: 'pipReports: the answers of Pip’s the person reported, and why',
    ai_usage: 'pipUsage',
    inbound_address:
      'inboundAddress: when it was made; never the address, which lets anyone send bookings in',
    subscription: 'billing.subscription; never the payment provider’s ids',
    credit_ledger: 'billing.pipCredits; never the payment reference',
    trip_pass: 'billing.tripPasses; never the payment reference',
    pass_credit: 'billing.passCredits; never the reference, which names the friend',
    referral_code: 'referrals.code',
    referral: 'referrals.claimedAt and friendsJoined; never who referred whom',
    account_notice: 'notices.account: account emails sent',
    weekly_notice: 'notices.weekly: weekly reminders sent',
    interest_list_entry:
      'interestList: the entry of the verified email; never its confirmation secret',
    audit_event: 'history: what the person did, and what the system recorded about the account',
  },
  leftOut: {
    verification: 'email verification and password reset secrets, which expire within hours',
    rate_limit: 'request counters keyed by address and path, tied to no account and short-lived',
    idempotency_key:
      'replays of recent requests, deleted after 7 days; what they changed is exported',
    interest_list_suppression: 'a one-way hash of an address that unsubscribed, tied to no account',
    interest_email_day: 'a daily count of interest-list emails, nobody’s data',
    payment_issue:
      'refunds and disputes the payment provider reported: the kind and its payment id, tied to no account (what a refund revoked is in billing and history)',
    push_notice:
      'which countdown pushes already went out, so none goes twice; the pushes held only the trip title',
  },
} as const;

/**
 * The interest-list entry of an account (ADR-0037): matched by the account's email, and only when that email is
 * verified, so nobody reaches another person's entry by signing up with their address.
 */
const interestAddress = (profile: { email: string; emailVerified: boolean }) =>
  profile.emailVerified ? normalizeEmail(profile.email) : null;

const stringify = (value: unknown): unknown =>
  typeof value === 'bigint'
    ? value.toString()
    : value instanceof Date
      ? value.toISOString()
      : Array.isArray(value)
        ? value.map(stringify)
        : value !== null && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stringify(v)]))
          : value;

const strip = <T extends Record<string, unknown>>(row: T, ...keys: (keyof T)[]) => {
  const copy = { ...row };
  for (const key of keys) delete copy[key];
  return copy;
};

/** Runs the queries at the same time and hands back each one's rows under its own name. */
async function allOf<T extends Record<string, unknown>>(
  queries: T,
): Promise<{ [K in keyof T]: Awaited<T[K]> }> {
  const names = Object.keys(queries);
  const results = await Promise.all(Object.values(queries));
  return Object.fromEntries(names.map((name, index) => [name, results[index]])) as {
    [K in keyof T]: Awaited<T[K]>;
  };
}

export function createAccountRepository(executor: Executor) {
  return {
    /** Everything the account holds, as plain JSON values (dates as ISO strings, money as decimal strings). */
    async exportFor(userId: string) {
      const [profile] = await executor
        .select({
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified,
          image: user.image,
          createdAt: user.createdAt,
        })
        .from(user)
        .where(eq(user.id, userId));
      if (!profile) return null;
      const listAddress = interestAddress(profile);
      const trips = await executor
        .select()
        .from(trip)
        .where(eq(trip.ownerId, userId))
        .orderBy(asc(trip.createdAt));
      const tripIds = trips.map((row) => row.id);
      const byTrip = tripIds.length > 0;
      const rows = await allOf({
        signIn: executor
          .select({ provider: account.providerId, createdAt: account.createdAt })
          .from(account)
          .where(eq(account.userId, userId)),
        // Where and when the person is signed in, without the session token.
        sessions: executor
          .select({
            createdAt: session.createdAt,
            updatedAt: session.updatedAt,
            expiresAt: session.expiresAt,
            ipAddress: session.ipAddress,
            userAgent: session.userAgent,
          })
          .from(session)
          .where(eq(session.userId, userId))
          .orderBy(asc(session.createdAt)),
        // The devices that receive notifications, without the token itself (a device identifier).
        devices: executor
          .select({ platform: pushToken.platform, createdAt: pushToken.createdAt })
          .from(pushToken)
          .where(eq(pushToken.userId, userId))
          .orderBy(asc(pushToken.createdAt)),
        preferences: executor
          .select()
          .from(userPreference)
          .where(eq(userPreference.userId, userId)),
        // Where the first visit came from (#202): campaign tags, a host name and a path, no IP address.
        origin: executor
          .select({
            utmSource: accountOrigin.utmSource,
            utmMedium: accountOrigin.utmMedium,
            utmCampaign: accountOrigin.utmCampaign,
            referrerDomain: accountOrigin.referrerDomain,
            landingPath: accountOrigin.landingPath,
            createdAt: accountOrigin.createdAt,
          })
          .from(accountOrigin)
          .where(eq(accountOrigin.userId, userId)),
        interest: listAddress
          ? executor
              .select({
                locale: interestListEntry.locale,
                source: interestListEntry.source,
                utmSource: interestListEntry.utmSource,
                utmMedium: interestListEntry.utmMedium,
                utmCampaign: interestListEntry.utmCampaign,
                referrerDomain: interestListEntry.referrerDomain,
                landingPath: interestListEntry.landingPath,
                consentAt: interestListEntry.consentAt,
                consentVersion: interestListEntry.consentVersion,
                confirmedAt: interestListEntry.confirmedAt,
                createdAt: interestListEntry.createdAt,
              })
              .from(interestListEntry)
              .where(eq(interestListEntry.email, listAddress))
          : [],
        // What the trips the person owns hold.
        stops: byTrip
          ? executor
              .select()
              .from(destination)
              .where(inArray(destination.tripId, tripIds))
              .orderBy(asc(destination.tripId), asc(destination.position))
          : [],
        expenses: byTrip
          ? executor
              .select()
              .from(expense)
              .where(inArray(expense.tripId, tripIds))
              .orderBy(asc(expense.createdAt))
          : [],
        savings: byTrip
          ? executor.select().from(tripSavings).where(inArray(tripSavings.tripId, tripIds))
          : [],
        checklist: byTrip
          ? executor
              .select()
              .from(checklistItem)
              .where(inArray(checklistItem.tripId, tripIds))
              .orderBy(asc(checklistItem.createdAt))
          : [],
        places: byTrip
          ? executor
              .select()
              .from(tripPlace)
              .where(inArray(tripPlace.tripId, tripIds))
              .orderBy(asc(tripPlace.tripId), asc(tripPlace.position))
          : [],
        connections: byTrip
          ? executor
              .select({
                tripId: pinConnection.tripId,
                kind: pinConnection.kind,
                fromStopId: pinConnection.fromDestinationId,
                toStopId: pinConnection.toDestinationId,
                mode: pinConnection.mode,
                label: pinConnection.label,
                createdAt: pinConnection.createdAt,
                updatedAt: pinConnection.updatedAt,
              })
              .from(pinConnection)
              .where(inArray(pinConnection.tripId, tripIds))
              .orderBy(asc(pinConnection.tripId), asc(pinConnection.position))
          : [],
        stamps: byTrip
          ? executor
              .select()
              .from(tripStamp)
              .where(inArray(tripStamp.tripId, tripIds))
              .orderBy(asc(tripStamp.earnedOn), asc(tripStamp.milestone))
          : [],
        departureSteps: byTrip
          ? executor
              .select()
              .from(departureStep)
              .where(inArray(departureStep.tripId, tripIds))
              .orderBy(asc(departureStep.doneAt), asc(departureStep.step))
          : [],
        departureEmails: byTrip
          ? executor
              .select()
              .from(departureNotice)
              .where(inArray(departureNotice.tripId, tripIds))
              .orderBy(asc(departureNotice.sentAt), asc(departureNotice.step))
          : [],
        // The public link without its slug, which is the link's whole secret.
        shares: byTrip
          ? executor
              .select({
                tripId: tripShare.tripId,
                showAmounts: tripShare.showAmounts,
                showPlaces: tripShare.showPlaces,
                createdAt: tripShare.createdAt,
              })
              .from(tripShare)
              .where(inArray(tripShare.tripId, tripIds))
          : [],
        // Invite links without the token's hash.
        invites: byTrip
          ? executor
              .select({
                tripId: tripInvite.tripId,
                role: tripInvite.role,
                createdAt: tripInvite.createdAt,
                expiresAt: tripInvite.expiresAt,
                revokedAt: tripInvite.revokedAt,
              })
              .from(tripInvite)
              .where(inArray(tripInvite.tripId, tripIds))
              .orderBy(asc(tripInvite.createdAt))
          : [],
        // The person's own rows on any trip, theirs or someone else's (also one they have left); never another
        // member's.
        memberships: executor
          .select({
            tripId: tripMember.tripId,
            role: tripMember.role,
            joinedAt: tripMember.joinedAt,
          })
          .from(tripMember)
          .where(eq(tripMember.userId, userId))
          .orderBy(asc(tripMember.joinedAt)),
        tripMoney: executor
          .select({
            tripId: tripPersonMoney.tripId,
            shareBp: tripPersonMoney.shareBp,
            savedMinor: tripPersonMoney.savedMinor,
            monthlyMinor: tripPersonMoney.monthlyMinor,
            updatedAt: tripPersonMoney.updatedAt,
          })
          .from(tripPersonMoney)
          .where(eq(tripPersonMoney.userId, userId))
          .orderBy(asc(tripPersonMoney.tripId)),
        checkins: executor
          .select({
            tripId: savingsCheckin.tripId,
            week: savingsCheckin.week,
            amountMinor: savingsCheckin.amountMinor,
            createdAt: savingsCheckin.createdAt,
          })
          .from(savingsCheckin)
          .where(eq(savingsCheckin.userId, userId))
          .orderBy(asc(savingsCheckin.week), asc(savingsCheckin.tripId)),
        // Costs on other people's trips that name the person as the one who paid.
        paidCosts: executor
          .select({
            tripId: expense.tripId,
            category: expense.category,
            status: expense.status,
            description: expense.description,
            amountMinor: expense.amountMinor,
            currency: expense.currency,
            tripAmountMinor: expense.tripAmountMinor,
            fxRate: expense.fxRate,
            fxSource: expense.fxSource,
            fxAsOf: expense.fxAsOf,
            createdAt: expense.createdAt,
            updatedAt: expense.updatedAt,
          })
          .from(expense)
          .innerJoin(trip, eq(trip.id, expense.tripId))
          .where(and(eq(expense.paidBy, userId), ne(trip.ownerId, userId)))
          .orderBy(asc(expense.createdAt)),
        milesBalances: executor
          .select({
            program: milesBalance.program,
            balance: milesBalance.balance,
            updatedAt: milesBalance.updatedAt,
          })
          .from(milesBalance)
          .where(eq(milesBalance.userId, userId))
          .orderBy(asc(milesBalance.program)),
        milesOnTrips: executor
          .select({
            tripId: tripMiles.tripId,
            program: tripMiles.program,
            miles: tripMiles.miles,
            updatedAt: tripMiles.updatedAt,
          })
          .from(tripMiles)
          .where(eq(tripMiles.userId, userId))
          .orderBy(asc(tripMiles.tripId), asc(tripMiles.program)),
        visas: executor
          .select()
          .from(visa)
          .where(eq(visa.userId, userId))
          .orderBy(asc(visa.stampedAt)),
        community: executor
          .select({ handle: communityProfile.handle, createdAt: communityProfile.createdAt })
          .from(communityProfile)
          .where(eq(communityProfile.userId, userId)),
        posts: executor.select().from(post).where(eq(post.authorId, userId)).orderBy(asc(post.id)),
        comments: executor
          .select()
          .from(postComment)
          .where(eq(postComment.authorId, userId))
          .orderBy(asc(postComment.id)),
        likes: executor
          .select({ postId: postLike.postId, createdAt: postLike.createdAt })
          .from(postLike)
          .where(eq(postLike.userId, userId)),
        commentLikes: executor
          .select({ commentId: commentLike.commentId, createdAt: commentLike.createdAt })
          .from(commentLike)
          .where(eq(commentLike.userId, userId)),
        saves: executor
          .select({ postId: postSave.postId, createdAt: postSave.createdAt })
          .from(postSave)
          .where(eq(postSave.userId, userId)),
        follows: executor
          .select({ handle: communityProfile.handle, createdAt: follow.createdAt })
          .from(follow)
          .innerJoin(communityProfile, eq(communityProfile.userId, follow.followeeId))
          .where(eq(follow.followerId, userId)),
        mutes: executor
          .select({ handle: communityProfile.handle, createdAt: mute.createdAt })
          .from(mute)
          .innerJoin(communityProfile, eq(communityProfile.userId, mute.mutedId))
          .where(eq(mute.userId, userId)),
        reports: executor
          .select({
            postId: postReport.postId,
            reason: postReport.reason,
            createdAt: postReport.createdAt,
          })
          .from(postReport)
          .where(eq(postReport.reporterId, userId)),
        media: executor
          .select()
          .from(mediaAsset)
          .where(eq(mediaAsset.ownerId, userId))
          .orderBy(asc(mediaAsset.createdAt)),
        proposals: executor
          .select({
            tripId: aiProposal.tripId,
            request: aiProposal.request,
            summary: aiProposal.summary,
            changes: aiProposal.changes,
            status: aiProposal.status,
            applied: aiProposal.applied,
            createdAt: aiProposal.createdAt,
            decidedAt: aiProposal.decidedAt,
          })
          .from(aiProposal)
          .where(eq(aiProposal.ownerId, userId))
          .orderBy(asc(aiProposal.createdAt)),
        pipReports: executor
          .select({
            tripId: aiProposal.tripId,
            request: aiProposal.request,
            reason: aiReport.reason,
            note: aiReport.note,
            createdAt: aiReport.createdAt,
          })
          .from(aiReport)
          .innerJoin(aiProposal, eq(aiProposal.id, aiReport.proposalId))
          .where(eq(aiProposal.ownerId, userId))
          .orderBy(asc(aiReport.createdAt)),
        pipUsage: executor
          .select({
            provider: aiUsage.provider,
            model: aiUsage.model,
            inputTokens: aiUsage.inputTokens,
            outputTokens: aiUsage.outputTokens,
            createdAt: aiUsage.createdAt,
          })
          .from(aiUsage)
          .where(eq(aiUsage.userId, userId))
          .orderBy(asc(aiUsage.createdAt)),
        // That the forwarding address exists, not the address: whoever has it can send bookings in.
        inbound: executor
          .select({ createdAt: inboundAddress.createdAt })
          .from(inboundAddress)
          .where(eq(inboundAddress.userId, userId)),
        // Plan, credits and passes without the payment provider's ids and references.
        plan: executor
          .select({
            plan: subscription.plan,
            interval: subscription.interval,
            status: subscription.status,
            startedAt: subscription.startedAt,
            currentPeriodEnd: subscription.currentPeriodEnd,
            updatedAt: subscription.updatedAt,
          })
          .from(subscription)
          .where(eq(subscription.userId, userId)),
        credits: executor
          .select({
            delta: creditLedger.delta,
            reason: creditLedger.reason,
            createdAt: creditLedger.createdAt,
          })
          .from(creditLedger)
          .where(eq(creditLedger.userId, userId))
          .orderBy(asc(creditLedger.createdAt)),
        passes: executor
          .select({
            tripId: tripPass.tripId,
            purchasedAt: tripPass.purchasedAt,
            validUntil: tripPass.validUntil,
            revokedAt: tripPass.revokedAt,
          })
          .from(tripPass)
          .where(eq(tripPass.userId, userId))
          .orderBy(asc(tripPass.purchasedAt)),
        passCredits: executor
          .select({
            reason: passCredit.reason,
            createdAt: passCredit.createdAt,
            usedTripId: passCredit.usedTripId,
            usedAt: passCredit.usedAt,
          })
          .from(passCredit)
          .where(eq(passCredit.userId, userId))
          .orderBy(asc(passCredit.createdAt)),
        // Referrals, never naming the other person: when this account named who sent it, and how many came
        // through its own link.
        code: executor
          .select({ code: referralCode.code, createdAt: referralCode.createdAt })
          .from(referralCode)
          .where(eq(referralCode.userId, userId)),
        claim: executor
          .select({ createdAt: referral.createdAt })
          .from(referral)
          .where(eq(referral.referredUserId, userId)),
        friends: executor
          .select({ joined: count() })
          .from(referral)
          .where(eq(referral.referrerUserId, userId)),
        accountNotices: executor
          .select({ kind: accountNotice.kind, sentAt: accountNotice.sentAt })
          .from(accountNotice)
          .where(eq(accountNotice.userId, userId))
          .orderBy(asc(accountNotice.sentAt)),
        weeklyNotices: executor
          .select({ week: weeklyNotice.week, sentAt: weeklyNotice.sentAt })
          .from(weeklyNotice)
          .where(eq(weeklyNotice.userId, userId))
          .orderBy(asc(weeklyNotice.week)),
        // What the person did, and what the system recorded about the account (an email that could not be
        // sent). Another person's actions are theirs, even on this person's trips.
        history: executor
          .select({
            occurredAt: auditEvent.occurredAt,
            actorKind: auditEvent.actorKind,
            action: auditEvent.action,
            entityType: auditEvent.entityType,
            entityId: auditEvent.entityId,
            metadata: auditEvent.metadata,
          })
          .from(auditEvent)
          .where(
            or(
              and(eq(auditEvent.actorKind, 'user'), eq(auditEvent.actorId, userId)),
              and(
                ne(auditEvent.actorKind, 'user'),
                eq(auditEvent.entityType, 'user'),
                eq(auditEvent.entityId, userId),
              ),
            ),
          )
          .orderBy(desc(auditEvent.occurredAt))
          .limit(10000),
      });
      const ofTrip = <T extends Record<string, unknown> & { tripId: string }>(
        list: readonly T[],
        tripId: string,
      ) => list.filter((row) => row.tripId === tripId).map((row) => strip(row, 'tripId'));
      /** Who paid a cost: the person, someone else on the trip (never who), or nobody named. */
      const payer = (paidBy: string | null) =>
        paidBy === null ? null : paidBy === userId ? 'you' : 'someone-else';
      const pref = rows.preferences[0];
      const code = rows.code[0];
      return stringify({
        account: {
          ...profile,
          signIn: rows.signIn,
          sessions: rows.sessions,
          notificationDevices: rows.devices,
          origin: rows.origin[0] ?? null,
        },
        preferences: pref ? strip(pref, 'userId') : null,
        trips: trips.map((row) => ({
          ...strip(row, 'ownerId'),
          stops: ofTrip(rows.stops, row.id),
          expenses: ofTrip(rows.expenses, row.id).map((cost) => ({
            ...cost,
            paidBy: payer(cost.paidBy),
          })),
          savings: ofTrip(rows.savings, row.id)[0] ?? null,
          checklist: ofTrip(rows.checklist, row.id),
          dayPlaces: ofTrip(rows.places, row.id),
          connections: ofTrip(rows.connections, row.id),
          stamps: ofTrip(rows.stamps, row.id),
          departureSteps: ofTrip(rows.departureSteps, row.id),
          departureEmails: ofTrip(rows.departureEmails, row.id),
          share: ofTrip(rows.shares, row.id)[0] ?? null,
          invites: ofTrip(rows.invites, row.id),
        })),
        memberships: rows.memberships,
        tripMoney: rows.tripMoney,
        savingsCheckins: rows.checkins,
        paidCosts: rows.paidCosts,
        miles: { balances: rows.milesBalances, onTrips: rows.milesOnTrips },
        visas: rows.visas.map((row) => strip(row, 'userId')),
        community: {
          handle: rows.community[0]?.handle ?? null,
          joinedAt: rows.community[0]?.createdAt ?? null,
          posts: rows.posts.map((row) => strip(row, 'authorId')),
          comments: rows.comments.map((row) => strip(row, 'authorId')),
          likes: rows.likes,
          commentLikes: rows.commentLikes,
          saves: rows.saves,
          follows: rows.follows,
          mutes: rows.mutes,
          reports: rows.reports,
        },
        media: rows.media.map((row) => strip(row, 'ownerId')),
        pipProposals: rows.proposals,
        pipReports: rows.pipReports,
        pipUsage: rows.pipUsage,
        inboundAddress: rows.inbound[0] ?? null,
        billing: {
          subscription: rows.plan[0] ?? null,
          pipCredits: rows.credits,
          tripPasses: rows.passes,
          passCredits: rows.passCredits,
        },
        referrals: {
          code: code?.code ?? null,
          codeCreatedAt: code?.createdAt ?? null,
          claimedAt: rows.claim[0]?.createdAt ?? null,
          friendsJoined: rows.friends[0]?.joined ?? 0,
        },
        notices: { account: rows.accountNotices, weekly: rows.weeklyNotices },
        interestList: rows.interest[0] ?? null,
        history: rows.history,
      }) as Record<string, unknown>;
    },

    /** Storage keys of the account's uploads, read before the rows go. */
    async mediaIdsOf(userId: string): Promise<string[]> {
      const rows = await executor
        .select({ id: mediaAsset.id })
        .from(mediaAsset)
        .where(eq(mediaAsset.ownerId, userId));
      return rows.map((row) => row.id);
    },

    /** Remembers a device for the person's notifications; a token another account registered moves here. */
    async savePushToken(userId: string, token: string, platform: string, at: Date): Promise<void> {
      await executor
        .insert(pushToken)
        .values({ token, userId, platform, createdAt: at, seenAt: at })
        .onConflictDoUpdate({ target: pushToken.token, set: { userId, platform, seenAt: at } });
    },

    /** Forgets one of the person's devices; `false` when it is not theirs or not known. */
    async removePushToken(userId: string, token: string): Promise<boolean> {
      const removed = await executor
        .delete(pushToken)
        .where(and(eq(pushToken.token, token), eq(pushToken.userId, userId)))
        .returning({ token: pushToken.token });
      return removed.length > 0;
    },

    /**
     * Deletes the account: its trips first (they refuse to go with the user on purpose), then the user, which
     * cascades to sessions, sign-in methods, preferences, visas, uploads and everything in the community. The
     * audit log keeps its rows; they name an id that no longer belongs to anyone and hold no personal data.
     */
    async deleteAccount(userId: string): Promise<void> {
      const [profile] = await executor
        .select({ email: user.email, emailVerified: user.emailVerified })
        .from(user)
        .where(eq(user.id, userId));
      const listAddress = profile ? interestAddress(profile) : null;
      if (listAddress) {
        await executor.delete(interestListEntry).where(eq(interestListEntry.email, listAddress));
      }
      await executor.delete(trip).where(eq(trip.ownerId, userId));
      await executor.delete(user).where(eq(user.id, userId));
    },

    /** A trip and everything in it (cascade). Only an archived trip of the owner. */
    async deleteArchivedTrip(tripId: string, ownerId: string): Promise<boolean> {
      const rows = await executor
        .delete(trip)
        .where(and(eq(trip.id, tripId), eq(trip.ownerId, ownerId), eq(trip.status, 'archived')))
        .returning({ id: trip.id });
      return rows.length > 0;
    },
  };
}

export type AccountRepository = ReturnType<typeof createAccountRepository>;
