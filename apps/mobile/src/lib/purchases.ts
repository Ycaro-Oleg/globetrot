/**
 * Store purchases through RevenueCat (ADR-0042): the plans with the store's 7-day free trial, credit packs and the
 * trip pass. RevenueCat knows the person by our user id, so the server can read what they bought; after every
 * purchase or restore the app asks the server to sync (`POST /v1/me/billing/store-sync`) instead of waiting for the
 * webhook. Prices always come from the store (its own price string), as the stores require.
 */
import type { ApiClient } from '@globetrot/api-client';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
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

let configuredFor: string | null = null;

/** Ties RevenueCat to the signed-in account (our user id), once per session. */
export async function identify(userId: string): Promise<void> {
  if (!apiKey || configuredFor === userId) return;
  if (configuredFor === null) Purchases.configure({ apiKey, appUserID: userId });
  else await Purchases.logIn(userId);
  configuredFor = userId;
}

/** On sign-out: the next account on this phone does not inherit these purchases. */
export async function forget(): Promise<void> {
  if (!apiKey || configuredFor === null) return;
  await Purchases.logOut().catch(() => undefined);
  configuredFor = null;
}

export type PlanKey = 'explorer' | 'voyager';
export type PeriodKey = 'year' | 'month';
export type PlanPackages = Partial<Record<`${PlanKey}:${PeriodKey}`, PurchasesPackage>>;

/** `explorer_yearly`, `explorer:yearly` → `explorer:year`. */
export function packageKey(productId: string): `${PlanKey}:${PeriodKey}` | null {
  const [name, period] = productId.toLowerCase().split(/[:_.]/);
  if (name !== 'explorer' && name !== 'voyager') return null;
  if (period === 'yearly' || period === 'annual' || period === 'year') return `${name}:year`;
  if (period === 'monthly' || period === 'month') return `${name}:month`;
  return null;
}

/** The plans on sale in the current offering, by plan and period. */
export async function loadPlans(): Promise<PlanPackages> {
  if (!apiKey) return {};
  const offerings = await Purchases.getOfferings();
  const plans: PlanPackages = {};
  for (const pkg of offerings.current?.availablePackages ?? []) {
    const key = packageKey(pkg.product.identifier);
    if (key) plans[key] = pkg;
  }
  return plans;
}

export const ONE_TIME_PRODUCTS = ['credits_50', 'credits_200', 'trip_pass'] as const;

export async function loadOneTime(): Promise<PurchasesStoreProduct[]> {
  if (!apiKey) return [];
  return Purchases.getProducts([...ONE_TIME_PRODUCTS], Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
}

export type PurchaseResult = 'bought' | 'cancelled' | 'failed';

const cancelled = (error: unknown) =>
  (error as { userCancelled?: boolean })?.userCancelled === true ||
  (error as { code?: string })?.code === Purchases.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR;

async function sync(api: ApiClient) {
  await api.POST('/v1/me/billing/store-sync').catch(() => undefined);
}

export async function buyPlan(api: ApiClient, pkg: PurchasesPackage): Promise<PurchaseResult> {
  try {
    await Purchases.purchasePackage(pkg);
    await sync(api);
    return 'bought';
  } catch (error) {
    return cancelled(error) ? 'cancelled' : 'failed';
  }
}

export async function buyOnce(
  api: ApiClient,
  product: PurchasesStoreProduct,
): Promise<PurchaseResult> {
  try {
    await Purchases.purchaseStoreProduct(product);
    await sync(api);
    return 'bought';
  } catch (error) {
    return cancelled(error) ? 'cancelled' : 'failed';
  }
}

/** "Restore purchases": brings back what this store account bought, on a new phone or after reinstalling. */
export async function restore(api: ApiClient): Promise<boolean> {
  if (!apiKey) return false;
  try {
    await Purchases.restorePurchases();
    await sync(api);
    return true;
  } catch {
    return false;
  }
}

export async function manageSubscriptions(): Promise<void> {
  if (apiKey) await Purchases.showManageSubscriptions().catch(() => undefined);
}
