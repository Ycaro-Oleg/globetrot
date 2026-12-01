import { setOfflineAllowed, shouldKeep } from './offline';

jest.mock('@tanstack/query-async-storage-persister', () => ({
  createAsyncStoragePersister: () => ({}),
}));

const query = (key: string, status = 'success') =>
  ({ queryKey: [key, 't1'], state: { status } }) as never;

describe('offline reading', () => {
  it('keeps nothing on the free plan or before the plan is known', () => {
    setOfflineAllowed(undefined);
    expect(shouldKeep(query('destinations'))).toBe(false);
    setOfflineAllowed('free');
    expect(shouldKeep(query('destinations'))).toBe(false);
  });

  it('keeps the trip reads on the free week and paid plans, never other queries or failures', () => {
    for (const access of ['trial', 'explorer', 'voyager']) {
      setOfflineAllowed(access);
      expect(shouldKeep(query('destinations'))).toBe(true);
      expect(shouldKeep(query('budget'))).toBe(true);
      expect(shouldKeep(query('places'))).toBe(false);
      expect(shouldKeep(query('store-products'))).toBe(false);
      expect(shouldKeep(query('budget', 'error'))).toBe(false);
    }
  });
});
