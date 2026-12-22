/**
 * What a screen needs to sell: the store's catalog for this person, and buying without surprises. A plan or a pass is
 * sold only after the server says the account has no plan (it may be paid on the web), asked again at the tap.
 */
import type { PurchasesPackage, PurchasesStoreProduct } from 'react-native-purchases';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import {
  buyOnce,
  buyPlan,
  EMPTY_STORE,
  identify,
  loadStore,
  openStore,
  purchasesAvailable,
  restore,
  storeName,
  type PurchaseResult,
  type RestoreResult,
} from './purchases';
import { useBilling, useMe } from './queries';
import { useSession } from './session';

/** `covered`: the account has a plan already, so nothing was opened or charged. */
export type StoreResult = PurchaseResult | RestoreResult | 'covered';

const SAID = {
  late: 'late',
  pending: 'pending',
  owned: 'owned',
  elsewhere: 'elsewhere',
  covered: 'covered',
  offline: 'offline',
  unsure: 'unsure',
  failed: 'failed',
  restored: 'restored',
  nothing: 'nothing',
  restoreFailed: 'restoreFailed',
  off: 'off',
} as const satisfies Record<Exclude<StoreResult, 'bought' | 'cancelled'>, string>;

export const isPaid = (access: string | undefined) => access === 'explorer' || access === 'voyager';

export function useStore() {
  const t = useTranslations('mobile.store');
  const { status, api } = useSession();
  const signedIn = status === 'signedIn';
  const queryClient = useQueryClient();
  const me = useMe(signedIn);
  const billing = useBilling(signedIn);
  const [busy, setBusy] = useState<string | null>(null);
  const available = purchasesAvailable();
  const userId = signedIn ? me.data?.id : undefined;

  const catalog = useQuery({
    queryKey: ['store', userId ?? 'visitor'],
    // Signed in, the store waits for who it is: a trial and a purchase belong to an account.
    enabled: available && (!signedIn || userId !== undefined),
    staleTime: 5 * 60_000,
    retry: 2,
    queryFn: async () => {
      if (!(await (userId ? identify(userId) : openStore()))) throw new Error('store');
      return loadStore();
    },
  });

  const attempt = async (
    key: string,
    exclusive: boolean,
    work: () => Promise<StoreResult>,
  ): Promise<StoreResult> => {
    if (busy !== null) return 'cancelled';
    setBusy(key);
    const result = await (async (): Promise<StoreResult> => {
      if (!available) return 'off';
      if (!userId || !(await identify(userId))) return 'offline';
      if (exclusive) {
        const fresh = await billing.refetch();
        if (fresh.isError || !fresh.data) return 'offline';
        if (isPaid(fresh.data.access)) return 'covered';
      }
      return work();
    })().catch(() => 'failed' as const);
    if (result === 'bought' || result === 'restored') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    if (result !== 'cancelled' && result !== 'offline') {
      await queryClient.invalidateQueries({ queryKey: ['billing'] }).catch(() => undefined);
      // The free trial is spent now: the next price shown must not promise it.
      void queryClient.invalidateQueries({ queryKey: ['store'] });
    }
    setBusy(null);
    return result;
  };

  // The store's catalog waits for the account, so not knowing who it is counts as not knowing the store.
  const problem =
    (available && catalog.isError) ||
    (signedIn && billing.isError && !billing.data) ||
    (signedIn && available && me.isError && !me.data);
  return {
    signedIn,
    billing: billing.data,
    store: catalog.data ?? EMPTY_STORE,
    /** Neither "nothing to sell" nor a price can be said yet. */
    loading:
      !problem &&
      ((signedIn && billing.data === undefined) || (available && catalog.data === undefined)),
    problem,
    retry: () =>
      Promise.all([
        ...(signedIn ? [me.refetch(), billing.refetch()] : []),
        ...(available && (!signedIn || userId) ? [catalog.refetch()] : []),
      ]),
    busy,
    buyPlan: (pkg: PurchasesPackage) => attempt('plan', true, () => buyPlan(api, pkg)),
    buyPass: (product: PurchasesStoreProduct) => attempt('pass', true, () => buyOnce(api, product)),
    buyCredits: (product: PurchasesStoreProduct) =>
      attempt(product.identifier, false, () => buyOnce(api, product)),
    restore: () => attempt('restore', false, () => restore(api)),
    /** What to tell the person, or null when there is nothing to say (backed out, or the screen says it better). */
    message: (result: StoreResult): string | null =>
      result === 'bought' || result === 'cancelled'
        ? null
        : t(SAID[result], { store: storeName() }),
  };
}
