import { createHash, createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import {
  createApplication,
  createInboundEmail,
  createNotifier,
  createInterestList,
  createPaymentEvents,
  createSharedTrips,
  type InterestHasher,
  type EmailPort,
  type AiPort,
  type PaymentsPort,
  type GeocodingPort,
  type NotablePlacesPort,
  type PhotoSearchPort,
  type StoragePort,
  type UserReader,
} from '@globetrot/application';
import {
  createAccountRepository,
  createAuditLog,
  createAssistantRepository,
  createBillingRepository,
  createShareRepository,
  createCommunityRepository,
  createConnectionRepository,
  createDestinationRepository,
  createMediaRepository,
  createChecklistRepository,
  createMemberRepository,
  createMetricsRepository,
  createDayPlaceRepository,
  createVisaRepository,
  createExpenseRepository,
  createInterestListStore,
  createSavingsRepository,
  createPreferencesRepository,
  createPushRepository,
  createTripRepository,
  createUnitOfWork,
  schema,
  type Database,
} from '@globetrot/db';
import { createExpoPush } from '@globetrot/push';
import { isInternalAddress, uuidV7 } from '@globetrot/domain';
import { getIP } from 'better-auth/api';
import { eq, sql } from 'drizzle-orm';
import { createApp, type AuthService } from './app';
import { createAuth, type Auth, type EmailFailure } from './auth';
import type { ApiConfig } from './config';
import { createEmail } from '@globetrot/mailer';
import { createCityIndex } from './cities';
import { createPexelsPhotos, createWikipediaPlaces } from './photos';
import { createGeoapifyGeocoder, createMemoryRateLimiter } from './places';
import { createS3Storage } from '@globetrot/storage';
import { createAnthropicAi, createDeepSeekAi, fallbackAi } from './ai';
import { reportError } from './monitoring';
import { createRevenueCat } from './revenuecat';
import { createStripePayments, createStripeWebhook } from './stripe';

/** Adapter: the application's `UserReader` port over the `user` table. Selects only what the port names. */
export function createUserReader(db: Database): UserReader {
  return {
    async findById(userId) {
      const [row] = await db
        .select({
          id: schema.user.id,
          email: schema.user.email,
          name: schema.user.name,
          emailVerified: schema.user.emailVerified,
        })
        .from(schema.user)
        .where(eq(schema.user.id, userId))
        .limit(1);
      return row ?? null;
    },
  };
}

/**
 * The interest list's keyed hashing (ADR-0037). The key is derived from the auth secret with its own label, so
 * no new secret exists; rotating the auth secret voids old unsubscribe links and the suppression list.
 */
export function createInterestHasher(secret: string): InterestHasher {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'globetrot/interest-list/v1', 32));
  return {
    mac: (value) => createHmac('sha256', key).update(value).digest('base64url'),
    digest: (value) => createHash('sha256').update(value).digest('hex'),
    equal(a, b) {
      const left = Buffer.from(a);
      const right = Buffer.from(b);
      return left.length === right.length && timingSafeEqual(left, right);
    },
  };
}

/**
 * What monitoring receives for a failed confirmation or reset email (#204): the email type and the error code,
 * nothing else. No address, name, link or token can be in it.
 */
export class EmailDeliveryFailed extends Error {
  constructor(template: string, code: string) {
    super(`${template} email not sent (${code})`);
    this.name = 'EmailDeliveryFailed';
  }
}

/** Adapter: Better Auth as the HTTP layer's `AuthService`. */
export function toAuthService(auth: Auth): AuthService {
  return {
    handler: (request) => auth.handler(request),
    async getSession(headers) {
      const session = await auth.api.getSession({ headers });
      return session ? { userId: session.user.id } : null;
    },
  };
}

/**
 * Composition root of the API: database and settings in, a ready HTTP app out. `overrides.email` replaces the
 * SMTP sender (tests pass a recording or no-op one).
 */
export function createServices(
  db: Database,
  config: ApiConfig,
  overrides: {
    readonly email?: EmailPort;
    readonly geocoding?: GeocodingPort;
    readonly photos?: PhotoSearchPort;
    readonly notablePlaces?: NotablePlacesPort;
    readonly storage?: StoragePort;
    readonly ai?: AiPort;
    readonly payments?: PaymentsPort;
    /** Stands in for Stripe's HTTP API in tests. */
    readonly stripeFetch?: typeof fetch;
    /** Stands in for RevenueCat's HTTP API in tests. */
    readonly revenueCatFetch?: typeof fetch;
    /** Stands in for error monitoring (Sentry) in tests. */
    readonly reportError?: (error: Error) => void;
  } = {},
) {
  const email = overrides.email ?? createEmail(config.email);
  const billing = createBillingRepository(db);
  const payments =
    overrides.payments ??
    // Waitlist mode (ADR-0045) closes checkout and the portal as if payments were off; the webhook below stays.
    createStripePayments(config.waitlist ? null : config.stripe, billing, {
      fetch: overrides.stripeFetch,
    });
  const users = createUserReader(db);
  const unitOfWork = createUnitOfWork(db);
  const clock = { now: () => new Date() };
  const ids = {
    newId: () => uuidV7(Date.now(), crypto.getRandomValues(new Uint8Array(10))),
    newToken: () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
  };
  const trips = createTripRepository(db);
  const destinations = createDestinationRepository(db);
  const paymentEvents = createPaymentEvents({
    users,
    billing,
    payments,
    trips,
    destinations,
    unitOfWork,
    clock,
    ids,
  });
  const revenueCat = config.revenueCat
    ? createRevenueCat(config.revenueCat, { fetch: overrides.revenueCatFetch, clock })
    : null;
  const webhook = createStripeWebhook(config.stripe, paymentEvents, {
    fetch: overrides.stripeFetch,
  });
  const report = overrides.reportError ?? reportError;
  const audit = createAuditLog(db);
  // A confirmation or reset email that failed (#204): reported to monitoring (when on) and counted for the
  // dashboard, with only the type and the error code. The person's screen still says "Sent".
  const onEmailFailure = async ({ template, code, userId }: EmailFailure) => {
    report(new EmailDeliveryFailed(template, code));
    await audit.record({
      id: ids.newId(),
      occurredAt: clock.now(),
      actor: { kind: 'system', userId: 'email' },
      action: 'email.failed',
      entityType: 'user',
      entityId: userId,
      metadata: { template, code },
    });
  };
  const auth = createAuth(db, config.auth, { email, onEmailFailure });
  const reads = {
    trips,
    destinations,
    expenses: createExpenseRepository(db),
    savings: createSavingsRepository(db),
    shares: createShareRepository(db),
    preferences: createPreferencesRepository(db),
  };
  const assistant = createAssistantRepository(db);
  // Destination photos (ADR-0038): stock photos only with a Pexels key; the encyclopedia needs none, but tests
  // and end-to-end runs (WIKIPEDIA_PLACES=off) never call out to it. One of each, so the signed-in trip and its
  // public page share what was already found.
  const photos = overrides.photos ?? createPexelsPhotos(config.pexelsKey);
  const notablePlaces =
    overrides.notablePlaces ??
    (config.nodeEnv === 'test' || !config.wikipediaPlaces
      ? { near: async () => null }
      : createWikipediaPlaces(config.wikimediaUserAgent));
  const rateLimiter = createMemoryRateLimiter();
  const application = createApplication({
    ...reads,
    users,
    checklist: createChecklistRepository(db),
    members: createMemberRepository(db),
    connections: createConnectionRepository(db),
    dayPlaces: createDayPlaceRepository(db),
    visas: createVisaRepository(db),
    community: createCommunityRepository(db),
    media: createMediaRepository(db),
    account: createAccountRepository(db),
    assistant,
    billing,
    // Without Stripe settings, checkout answers 503 (ADR-0019).
    payments,
    ai:
      overrides.ai ??
      fallbackAi([createDeepSeekAi(config.ai), createAnthropicAi(config.aiFallback)]),
    storage: overrides.storage ?? createS3Storage(config.storage),
    unitOfWork,
    clock,
    ids,
    geocoding: overrides.geocoding ?? createGeoapifyGeocoder(config.geoapifyKey),
    cities: createCityIndex(),
    photos,
    notablePlaces,
    rateLimiter,
    // Pushes to the phone app (ADR-0040), e.g. "someone joined your trip". None in tests: nothing goes out.
    ...(config.nodeEnv === 'test'
      ? {}
      : {
          notifier: createNotifier({
            push: createExpoPush(
              config.expoAccessToken ? { accessToken: config.expoAccessToken } : {},
            ),
            devices: createPushRepository(db),
          }),
        }),
    ...(revenueCat ? { store: revenueCat.store } : {}),
    // The internal dashboard (ADR-0031): only the addresses in ADMIN_EMAILS, with a verified email.
    admins: {
      async isAdmin(userId: string) {
        const user = await users.findById(userId);
        return Boolean(
          user?.emailVerified && config.adminEmails.includes(user.email.toLowerCase()),
        );
      },
    },
    metrics: createMetricsRepository(db, config.internalAccounts),
  });
  // The interest list (ADR-0037). Links point at the web origin, which proxies `/v1/*` to this API.
  const web = config.auth.baseURL;
  const query = (token: string) => `token=${encodeURIComponent(token)}`;
  const interestList = createInterestList({
    store: createInterestListStore(db),
    email,
    clock,
    ids,
    hasher: createInterestHasher(config.auth.secret),
    links: {
      confirmPage: (token, locale) => `${web}/list/confirm?${query(token)}&lang=${locale}`,
      unsubscribePage: (token, locale) => `${web}/list/unsubscribe?${query(token)}&lang=${locale}`,
      oneClick: (token) => `${web}/v1/leads/unsubscribe?${query(token)}`,
    },
    isInternal: (address) => isInternalAddress(address, config.internalAccounts),
    dailyEmailCap: config.interestList.dailyEmails,
    log: (message) => console.info(message),
  });
  // Counted in memory only. The client address comes from Better Auth's own resolution with the same settings as
  // the sign-in limits, so a change to how the address is read applies to both.
  const leadLimiter = createMemoryRateLimiter();
  const app = createApp({
    auth: toAuthService(auth),
    leads: {
      list: interestList,
      // Off until the owner switches the list on (FEATURE_INTEREST_LIST, with the web's form): joining answers 404.
      joinOpen: config.interestList.open,
      allow: (request, bucket, perMinute) =>
        leadLimiter.consume(
          `leads:${bucket}:${getIP(request, auth.options) ?? 'unknown'}`,
          perMinute,
        ),
    },
    sharedTrips: createSharedTrips({
      ...reads,
      dayPlaces: createDayPlaceRepository(db),
      clock,
      photos,
      notablePlaces,
      rateLimiter,
    }),
    application,
    trustedOrigins: config.auth.trustedOrigins,
    readiness: async () => {
      await db.execute(sql`select 1`);
      return true;
    },
    enabledProviders: config.auth.google ? ['google'] : [],
    paymentWebhook: config.stripe ? (raw, signature) => webhook.handle(raw, signature) : undefined,
    storeWebhook: revenueCat
      ? (authorization, body) => revenueCat.handle(authorization, body, paymentEvents)
      : undefined,
    inboundEmail: config.inboundEmail
      ? {
          ...config.inboundEmail,
          receive: createInboundEmail({ assistant, trips }, application).receive,
        }
      : undefined,
    onUnexpectedError: reportError,
  });
  return { auth, app };
}
