import type { ApiClient } from '@globetrot/api-client';
import type { PurchasesPackage, PurchasesStoreProduct } from 'react-native-purchases';
import type * as Store from './purchases';

jest.mock('expo-constants', () => ({
  expoConfig: { extra: { revenueCatAndroidKey: 'goog_test', revenueCatIosKey: 'appl_test' } },
}));

type Sdk = Record<string, jest.Mock>;

/** The module keeps who RevenueCat knows for the life of the process: each test gets its own process. */
function fresh(): { store: typeof Store; sdk: Sdk } {
  jest.resetModules();
  const sdk = require('react-native-purchases').default as Sdk;
  for (const mock of Object.values(sdk)) if (jest.isMockFunction(mock)) mock.mockClear();
  return { store: require('./purchases') as typeof Store, sdk };
}

const synced = { POST: jest.fn(async () => ({ data: { applied: 1 } })) } as unknown as ApiClient;
const pkg = {} as PurchasesPackage;

describe('who RevenueCat knows', () => {
  it('is configured once and always logs the next account in, also after a sign-out', async () => {
    const { store, sdk } = fresh();
    expect(await store.identify('ana')).toBe(true);
    await store.identify('ana');
    expect(sdk.configure).toHaveBeenCalledTimes(1);
    expect(sdk.configure).toHaveBeenCalledWith({ apiKey: expect.any(String), appUserID: 'ana' });
    expect(sdk.logIn).not.toHaveBeenCalled();

    await store.forget();
    expect(sdk.logOut).toHaveBeenCalledTimes(1);
    await store.identify('ana');
    expect(sdk.configure).toHaveBeenCalledTimes(1);
    expect(sdk.logIn).toHaveBeenLastCalledWith('ana');
  });

  it('shows prices before an account, then buys only as that account', async () => {
    const { store, sdk } = fresh();
    await store.openStore();
    expect(await store.buyPlan(synced, pkg)).toBe('offline');
    expect(sdk.purchasePackage).not.toHaveBeenCalled();
    await store.identify('ana');
    expect(sdk.logIn).toHaveBeenCalledWith('ana');
    expect(await store.buyPlan(synced, pkg)).toBe('bought');
  });

  it('sells nothing when the login fails', async () => {
    const { store, sdk } = fresh();
    await store.openStore();
    sdk.logIn!.mockRejectedValueOnce({ code: '10' });
    expect(await store.identify('ana')).toBe(false);
    expect(await store.buyPlan(synced, pkg)).toBe('offline');
  });
});

describe('a store plan the server does not know', () => {
  it('asks the server to read the store once, and only without a plan', async () => {
    const { store, sdk } = fresh();
    const api = { POST: jest.fn(async () => ({ data: { applied: 1 } })) };
    const client = api as unknown as ApiClient;
    sdk.getCustomerInfo!.mockResolvedValue({ activeSubscriptions: ['explorer:yearly'] });
    expect(await store.catchUp(client, 'ana', true)).toBe(false);
    expect(await store.catchUp(client, 'ana', false)).toBe(true);
    expect(await store.catchUp(client, 'ana', false)).toBe(false);
    expect(api.POST).toHaveBeenCalledTimes(1);
  });

  it('leaves the server alone when the store has no plan', async () => {
    const { store, sdk } = fresh();
    const api = { POST: jest.fn() };
    sdk.getCustomerInfo!.mockResolvedValue({ activeSubscriptions: [] });
    expect(await store.catchUp(api as unknown as ApiClient, 'ana', false)).toBe(false);
    expect(api.POST).not.toHaveBeenCalled();
  });
});

describe('what a purchase answers', () => {
  it.each([
    [{ userCancelled: true, code: '1' }, 'cancelled'],
    [{ code: '20' }, 'pending'],
    [{ code: '6' }, 'owned'],
    [{ code: '7' }, 'elsewhere'],
    [{ code: '10' }, 'unsure'],
    [{ code: '2' }, 'failed'],
    [new Error('unknown'), 'failed'],
  ])('%j is %s', async (error, result) => {
    const { store, sdk } = fresh();
    await store.identify('ana');
    sdk.purchasePackage!.mockRejectedValueOnce(error);
    expect(await store.buyPlan(synced, pkg)).toBe(result);
  });

  it('says a paid purchase is on its way when the server does not answer', async () => {
    jest.useFakeTimers();
    const { store } = fresh();
    await store.identify('ana');
    const down = { POST: jest.fn(async () => ({ error: {} })) } as unknown as ApiClient;
    const answer = store.buyPlan(down, pkg);
    await jest.runAllTimersAsync();
    expect(await answer).toBe('late');
    expect(down.POST).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('tells a restore that found something from one that did not', async () => {
    const { store, sdk } = fresh();
    await store.identify('ana');
    sdk.restorePurchases!.mockResolvedValueOnce({ activeSubscriptions: [] });
    expect(await store.restore(synced)).toBe('nothing');
    sdk.restorePurchases!.mockResolvedValueOnce({ activeSubscriptions: ['explorer:yearly'] });
    expect(await store.restore(synced)).toBe('restored');
  });
});

describe('what the store sells', () => {
  it('reads the plan from iOS and Google Play product ids', () => {
    const { store } = fresh();
    expect(store.packageKey('explorer_yearly')).toBe('explorer:year');
    expect(store.packageKey('voyager:monthly')).toBe('voyager:month');
    expect(store.packageKey('credits_50')).toBeNull();
  });

  it('promises free days only when the store gives them to this person', () => {
    const { store } = fresh();
    const google = {
      defaultOption: { freePhase: { billingPeriod: { unit: 'WEEK', value: 1 } } },
      introPrice: null,
    } as unknown as PurchasesStoreProduct;
    expect(store.freeTrialDays(google, false)).toBe(7);
    const used = { defaultOption: { freePhase: null }, introPrice: null };
    expect(store.freeTrialDays(used as unknown as PurchasesStoreProduct, false)).toBe(0);
    const apple = {
      defaultOption: null,
      introPrice: { price: 0, periodUnit: 'DAY', periodNumberOfUnits: 7, cycles: 1 },
    } as unknown as PurchasesStoreProduct;
    expect(store.freeTrialDays(apple, true)).toBe(7);
    expect(store.freeTrialDays(apple, false)).toBe(0);
  });

  it('is empty without an offering, and an error without a connection', async () => {
    const { store, sdk } = fresh();
    sdk.getOfferings!.mockRejectedValueOnce({ code: '23' });
    expect(await store.loadStore()).toEqual({ plans: {}, pass: null, credits: [] });
    sdk.getOfferings!.mockRejectedValueOnce({ code: '10' });
    await expect(store.loadStore()).rejects.toMatchObject({ code: '10' });
  });

  it('works the yearly saving out of the store’s own prices', () => {
    const { store } = fresh();
    const plan = (amount: number) => ({ pkg, price: '', amount, perMonth: null, trialDays: 0 });
    const plans = { 'explorer:year': plan(119), 'explorer:month': plan(14.9) };
    expect(store.storeSaving(plans, 'explorer')).toBe(33);
    expect(store.storeSaving(plans, 'voyager')).toBe(0);
  });
});
