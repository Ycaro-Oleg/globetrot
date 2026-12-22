/**
 * Store purchases through RevenueCat (ADR-0042): the plans with the store's free trial, credit packs and the trip
 * pass. RevenueCat knows the person by our user id, so the server can read what they bought; after every purchase or
 * restore the app asks the server to sync (`POST /v1/me/billing/store-sync`) instead of waiting for the webhook.
 * Prices always come from the store (its own price string), as the stores require. Screens use `useStore`.
 */
import type { ApiClient } from '@globetrot/api-client';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import Purchases, {
  type PurchasesPackage,
  type PurchasesStoreProduct,
} from 'react-native-purchases';

const extra = (Constants.expoConfig?.extra ?? {}) as {
  revenueCatAndroidKey?: string;
  revenueCatIosKey?: string;
};
const apiKey =
  Platform.OS === 'ios'
    ? extra.revenueCatIosKey
    : Platform.OS === 'android'
      ? extra.revenueCatAndroidKey
      : undefined;

/** False on the web preview and until the owner sets the RevenueCat keys. */
export const purchasesAvailable = (): boolean => Boolean(apiKey);

export const storeName = () => (Platform.OS === 'ios' ? 'App Store' : 'Google Play');

/** The SDK is configured once per process; who it knows (`identity`) changes with the session. */
let configured = false;
let identity: string | null = null;

/** Signing in, out and in again can overlap: each change of person waits for the one before it. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = turn.then(work);
  turn = next.catch(() => undefined);
  return next;
}

/** Ties RevenueCat to the signed-in account (our user id). False when it could not: then nothing may be bought. */
export async function identify(userId: string): Promise<boolean> {
  const key = apiKey;
  if (!key) return false;
  return inTurn(async () => {
    if (identity === userId) return true;
    if (configured) await Purchases.logIn(userId);
    else {
      Purchases.configure({ apiKey: key, appUserID: userId });
      configured = true;
    }
    identity = userId;
    return true;
  }).catch(() => false);
}

/** Lets someone without an account see the store's prices. Buying still needs `identify`. */
export async function openStore(): Promise<boolean> {
  const key = apiKey;
  if (!key) return false;
  return inTurn(async () => {
    if (!configured) Purchases.configure({ apiKey: key });
    configured = true;
    return true;
  }).catch(() => false);
}

/** On sign-out: the next account on this phone does not inherit these purchases. */
export async function forget(): Promise<void> {
  if (!apiKey) return;
  await inTurn(async () => {
    if (identity === null) return;
    identity = null;
    await Purchases.logOut();
  }).catch(() => undefined);
}

export type PlanKey = 'explorer' | 'voyager';
export type PeriodKey = 'year' | 'month';

export interface StorePlan {
  readonly pkg: PurchasesPackage;
  /** The store's own price string, for the whole period. */
  readonly price: string;
  readonly amount: number;
  /** The yearly price spread over the months, as the store writes it. */
  readonly perMonth: string | null;
  /** The free phase the store gives this person, in days; 0 when there is none (used before, or not set up). */
  readonly trialDays: number;
}
export type StorePlans = Partial<Record<`${PlanKey}:${PeriodKey}`, StorePlan>>;

export interface StoreCatalog {
  readonly plans: StorePlans;
  readonly pass: PurchasesStoreProduct | null;
  readonly credits: readonly PurchasesStoreProduct[];
}
export const EMPTY_STORE: StoreCatalog = { plans: {}, pass: null, credits: [] };

/** `explorer_yearly`, `explorer:yearly` → `explorer:year`. */
export function packageKey(productId: string): `${PlanKey}:${PeriodKey}` | null {
  const [name, period] = productId.toLowerCase().split(/[:_.]/);
  if (name !== 'explorer' && name !== 'voyager') return null;
  if (period === 'yearly' || period === 'annual' || period === 'year') return `${name}:year`;
  if (period === 'monthly' || period === 'month') return `${name}:month`;
  return null;
}

const UNIT_DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
const inDays = (unit: string, count: number) => (UNIT_DAYS[unit] ?? 0) * count;

/**
 * The free days this product really starts with. Google Play lists an offer only to someone who can take it; Apple
 * lists it to everyone and answers eligibility apart (`eligible`).
 */
export function freeTrialDays(
  product: Pick<PurchasesStoreProduct, 'defaultOption' | 'introPrice'>,
  eligible: boolean,
): number {
  const free = product.defaultOption?.freePhase;
  if (free) return inDays(free.billingPeriod.unit, free.billingPeriod.value);
  const intro = product.introPrice;
  if (!eligible || !intro || intro.price !== 0) return 0;
  return inDays(intro.periodUnit, intro.periodNumberOfUnits * intro.cycles);
}

/** RevenueCat's error codes (`PURCHASES_ERROR_CODE`), by what they mean to the person. */
const ERRORS: Record<string, Exclude<PurchaseResult, 'bought' | 'late'>> = {
  '1': 'cancelled',
  '6': 'owned',
  '7': 'elsewhere',
  '10': 'unsure',
  '12': 'unsure',
  '13': 'elsewhere',
  '20': 'pending',
  '16': 'unsure',
  '35': 'unsure',
  '40': 'elsewhere',
};
/** No offering set up in RevenueCat, or its products are not in the store yet: nothing to sell, not a failure. */
const NOT_SET_UP = '23';
const codeOf = (error: unknown) => String((error as { code?: unknown } | null)?.code ?? '');

const ONE_TIME_PRODUCTS = ['credits_50', 'credits_200', 'trip_pass'] as const;

/** Everything on sale: the plans in the current offering and the one-time products. Throws when it cannot know. */
export async function loadStore(): Promise<StoreCatalog> {
  if (!apiKey) return EMPTY_STORE;
  const [offerings, products] = await Promise.all([
    Purchases.getOfferings().catch((error: unknown) => {
      if (codeOf(error) === NOT_SET_UP) return null;
      throw error;
    }),
    Purchases.getProducts(
      [...ONE_TIME_PRODUCTS],
      Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION,
    ).catch(() => []),
  ]);
  const packages = offerings?.current?.availablePackages ?? [];
  const eligibility =
    Platform.OS === 'ios' && packages.length > 0
      ? await Purchases.checkTrialOrIntroductoryPriceEligibility(
          packages.map((pkg) => pkg.product.identifier),
        ).catch(() => ({}) as Record<string, { status: number }>)
      : {};
  const plans: StorePlans = {};
  for (const pkg of packages) {
    const key = packageKey(pkg.product.identifier);
    if (!key) continue;
    // 2 is INTRO_ELIGIBILITY_STATUS_ELIGIBLE; "unknown" is not a promise to make.
    const eligible =
      (eligibility as Record<string, { status: number }>)[pkg.product.identifier]?.status === 2;
    plans[key] = {
      pkg,
      price: pkg.product.priceString,
      amount: pkg.product.price,
      perMonth: key.endsWith(':year') ? (pkg.product.pricePerMonthString ?? null) : null,
      trialDays: freeTrialDays(pkg.product, eligible),
    };
  }
  const starting = (id: string) => products.filter((product) => product.identifier.startsWith(id));
  return {
    plans,
    pass: starting('trip_pass')[0] ?? null,
    credits: [...starting('credits_50'), ...starting('credits_200')],
  };
}

/** Percent saved by paying the year at once, from the store's own prices; 0 when both are not on sale. */
export function storeSaving(plans: StorePlans, plan: PlanKey): number {
  const year = plans[`${plan}:year`]?.amount;
  const month = plans[`${plan}:month`]?.amount;
  if (!year || !month) return 0;
  return Math.max(0, Math.floor((1 - year / (month * 12)) * 100));
}

/**
 * `late`: paid, but our server has not heard yet (the webhook will tell it). `pending`: the store waits for the
 * payment (Pix, cash). `owned`: this store account has it already. `elsewhere`: it is on another Globetrot account.
 * `offline`: nothing was opened. `unsure`: the connection dropped on the way, so the store may have charged.
 */
export type PurchaseResult =
  | 'bought'
  | 'late'
  | 'cancelled'
  | 'pending'
  | 'owned'
  | 'elsewhere'
  | 'offline'
  | 'unsure'
  | 'failed';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks the server to read the purchase, again if it does not answer. */
async function sync(api: ApiClient): Promise<boolean> {
  for (const pause of [0, 800, 2000]) {
    if (pause > 0) await wait(pause);
    const answer = await api.POST('/v1/me/billing/store-sync').catch(() => null);
    if (answer?.data) return true;
  }
  return false;
}

async function purchase(api: ApiClient, buy: () => Promise<unknown>): Promise<PurchaseResult> {
  // Never under an anonymous id: the server could not tell whose it is.
  if (identity === null) return 'offline';
  try {
    await buy();
  } catch (error) {
    if ((error as { userCancelled?: boolean } | null)?.userCancelled === true) return 'cancelled';
    return ERRORS[codeOf(error)] ?? 'failed';
  }
  return (await sync(api)) ? 'bought' : 'late';
}

export const buyPlan = (api: ApiClient, pkg: PurchasesPackage) =>
  purchase(api, () => Purchases.purchasePackage(pkg));

export const buyOnce = (api: ApiClient, product: PurchasesStoreProduct) =>
  purchase(api, () => Purchases.purchaseStoreProduct(product));

export type RestoreResult = 'restored' | 'nothing' | 'late' | 'restoreFailed' | 'off';

/** "Restore purchases": brings back what this store account bought, on a new phone or after reinstalling. */
export async function restore(api: ApiClient): Promise<RestoreResult> {
  if (!apiKey) return 'off';
  if (identity === null) return 'restoreFailed';
  try {
    const info = await Purchases.restorePurchases();
    const synced = await sync(api);
    if (info.activeSubscriptions.length === 0) return 'nothing';
    return synced ? 'restored' : 'late';
  } catch {
    return 'restoreFailed';
  }
}

/** The account whose store plan was already looked at since the app opened. */
let caughtUp: string | null = null;

/**
 * Once per opening: the store says this account has a plan and the server says it has none (its first notice was
 * missed, or came while another plan ran), so the server reads the store again. True when it did.
 */
export async function catchUp(api: ApiClient, userId: string, paid: boolean): Promise<boolean> {
  if (paid || caughtUp === userId || !(await identify(userId))) return false;
  caughtUp = userId;
  try {
    const info = await Purchases.getCustomerInfo();
    return info.activeSubscriptions.length > 0 && (await sync(api));
  } catch {
    return false;
  }
}

const SUBSCRIPTIONS_PAGE =
  Platform.OS === 'ios'
    ? 'https://apps.apple.com/account/subscriptions'
    : 'https://play.google.com/store/account/subscriptions?package=br.com.globetrot.app';

/** Opens the store's own page for its subscriptions. False when the phone could not. */
export async function manageSubscriptions(): Promise<boolean> {
  try {
    if (configured) await Purchases.showManageSubscriptions();
    else await Linking.openURL(SUBSCRIPTIONS_PAGE);
    return true;
  } catch {
    return Linking.openURL(SUBSCRIPTIONS_PAGE).then(
      () => true,
      () => false,
    );
  }
}
