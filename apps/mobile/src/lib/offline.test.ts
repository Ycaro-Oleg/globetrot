import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/react-query-persist-client';
import type * as Offline from './offline';

/** A fresh module is a fresh start of the app: what it knows comes from the phone's storage. */
const appStart = (): typeof Offline => {
  let module!: typeof Offline;
  jest.isolateModules(() => {
    jest.doMock('@react-native-async-storage/async-storage', () => ({
      __esModule: true,
      default: AsyncStorage,
    }));
    module = require('./offline');
  });
  return module;
};
const query = (name: string, tripId: string, state: object = { status: 'success', data: 1 }) =>
  ({ queryKey: [name, tripId], state }) as never;
const save = (app: typeof Offline, queryClient: QueryClient) =>
  persistQueryClientSave({
    queryClient,
    persister: app.persister,
    dehydrateOptions: { shouldDehydrateQuery: app.shouldKeep },
  });
const restore = (app: typeof Offline, queryClient: QueryClient) =>
  persistQueryClientRestore({ queryClient, persister: app.persister });
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => AsyncStorage.clear());

describe('what is kept', () => {
  it('keeps nothing on the free plan or before the plan is known', async () => {
    const app = appStart();
    expect(app.shouldKeep(query('destinations', 't1'))).toBe(false);
    await app.rememberAccess({ access: 'free', passes: [] });
    expect(app.shouldKeep(query('destinations', 't1'))).toBe(false);
    expect(app.shouldKeep(query('trips', 'x'))).toBe(false);
  });

  it('keeps the trip reads on the free week and paid plans, never other queries', async () => {
    const app = appStart();
    for (const access of ['trial', 'explorer', 'voyager']) {
      await app.rememberAccess({ access, passes: [] });
      for (const name of ['destinations', 'budget', 'day-places', 'departure', 'trip-photos'])
        expect(app.shouldKeep(query(name, 't1'))).toBe(true);
      expect(app.shouldKeep(query('places', 't1'))).toBe(false);
      expect(app.shouldKeep(query('store-products', 't1'))).toBe(false);
      expect(app.shouldKeep(query('budget', 't1', { status: 'error', data: undefined }))).toBe(
        false,
      );
    }
  });

  it('counts a trip pass, for that trip only', async () => {
    const app = appStart();
    await app.rememberAccess({ access: 'free', passes: [{ tripId: 't1' }] });
    expect(app.shouldKeep(query('trips', 'x'))).toBe(true);
    expect(app.shouldKeep(query('day-places', 't1'))).toBe(true);
    expect(app.shouldKeep(query('day-places', 't2'))).toBe(false);
  });
});

describe('starting without internet', () => {
  const online = async () => {
    const app = appStart();
    await app.rememberAccess({ access: 'trial', passes: [] });
    const client = new QueryClient();
    client.setQueryData(['destinations', 't1'], [{ id: 's1', name: 'Lisboa' }]);
    await save(app, client);
    await settle();
  };

  it('opens the copy, and a refresh that fails neither hides nor wipes it', async () => {
    await online();
    const app = appStart();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await restore(app, client);
    expect(client.getQueryData(['destinations', 't1'])).toEqual([{ id: 's1', name: 'Lisboa' }]);
    // No connection: the refresh fails, billing never answers, and the cache is written again.
    await client
      .fetchQuery({
        queryKey: ['destinations', 't1'],
        queryFn: () => Promise.reject(new Error('offline')),
      })
      .catch(() => undefined);
    expect(client.getQueryState(['destinations', 't1'])?.status).toBe('error');
    await save(app, client);
    await settle();
    const next = new QueryClient();
    await restore(appStart(), next);
    expect(next.getQueryData(['destinations', 't1'])).toEqual([{ id: 's1', name: 'Lisboa' }]);
    expect(next.getQueryState(['destinations', 't1'])).toMatchObject({
      status: 'success',
      error: null,
    });
  });

  it('forgets the copy on sign-out and when the plan no longer includes it', async () => {
    await online();
    const app = appStart();
    await app.rememberAccess({ access: 'free', passes: [] });
    const free = new QueryClient();
    await restore(appStart(), free);
    expect(free.getQueryData(['destinations', 't1'])).toBeUndefined();

    await online();
    await appStart().clearOffline();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });
});
