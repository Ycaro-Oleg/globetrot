import { addStop, patchStop, type Stop } from './route';
import {
  dropRoutes,
  RETRY_DELAY,
  RouteStore,
  SAVE_DELAY,
  sendRoutes,
  type SendResult,
} from './route-store';

const base = addStop([], {
  key: 'lisbon',
  name: 'Lisboa',
  countryCode: 'PT',
  region: null,
  latitude: 38.7,
  longitude: -9.1,
});
const nights = (count: number) => (stops: readonly Stop[]) =>
  patchStop(stops, 'lisbon', { nights: count });
const note = (text: string) => (stops: readonly Stop[]) =>
  patchStop(stops, 'lisbon', { note: text });

function setup() {
  const answers: ((result: SendResult) => void)[] = [];
  const send = jest.fn(
    (_stops: readonly Stop[]) => new Promise<SendResult>((resolve) => answers.push(resolve)),
  );
  const onIdle = jest.fn();
  const store = new RouteStore(send, onIdle);
  store.load(base);
  const answer = async (result: SendResult) => {
    answers.shift()?.(result);
    await jest.advanceTimersByTimeAsync(0);
  };
  const sent = (call: number) => send.mock.calls[call]?.[0][0];
  return { store, send, sent, answer, onIdle };
}
const ok: SendResult = { ok: true, stamped: [] };

describe('saving the route', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    dropRoutes();
    jest.useRealTimers();
  });

  it('waits for a pause, then sends the last version once', async () => {
    const { store, send, sent, answer } = setup();
    store.change(nights(2));
    store.change(nights(3));
    jest.advanceTimersByTime(SAVE_DELAY - 1);
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(sent(0)?.nights).toBe(3);
    await answer(ok);
    expect(store.getState().save).toBe('saved');
  });

  it('never has two saves on the way: an edit made meanwhile goes next', async () => {
    const { store, send, sent, answer } = setup();
    store.change(nights(2));
    const first = store.flush();
    store.change(nights(5));
    const second = store.flush();
    expect(send).toHaveBeenCalledTimes(1);
    await answer(ok);
    await first;
    expect(send).toHaveBeenCalledTimes(2);
    expect(sent(1)?.nights).toBe(5);
    await answer(ok);
    expect(await second).toBe(true);
    expect(store.getState().save).toBe('saved');
  });

  it('keeps a failed save and sends it again by itself, or when asked', async () => {
    const { store, send, sent, answer } = setup();
    store.change(nights(4));
    const leaving = store.flush();
    await answer({ ok: false, retry: true });
    expect(await leaving).toBe(false);
    expect(store.getState().save).toBe('failed');
    jest.advanceTimersByTime(RETRY_DELAY);
    expect(send).toHaveBeenCalledTimes(2);
    await answer({ ok: false, retry: false });
    jest.advanceTimersByTime(RETRY_DELAY * 2);
    expect(send).toHaveBeenCalledTimes(2);
    const asked = store.flush();
    expect(sent(2)?.nights).toBe(4);
    await answer(ok);
    expect(await asked).toBe(true);
  });

  it('counts no answer as a failure to retry', async () => {
    const store = new RouteStore(() => Promise.reject(new TypeError('Network request failed')));
    store.load(base);
    store.change(nights(2));
    expect(await store.flush()).toBe(false);
    expect(store.getState()).toMatchObject({ save: 'failed' });
  });

  it('makes one step of Undo out of typing, and a new one after a pause in it', () => {
    const { store } = setup();
    store.change(note('t'), 'note:lisbon');
    store.change(note('tr'), 'note:lisbon');
    store.seal();
    store.change(note('tram'), 'note:lisbon');
    expect(store.undo()[0]?.note).toBe('tr');
    expect(store.undo()[0]?.note).toBeNull();
    expect(store.getState().canUndo).toBe(false);
  });

  it('takes the server’s route again only when nothing of ours is waiting', async () => {
    const { store, answer } = setup();
    const theirs = nights(9)(base);
    store.change(nights(2));
    store.load(theirs);
    expect(store.getState().edited?.[0]?.nights).toBe(2);
    void store.flush();
    await answer(ok);
    store.load(theirs);
    expect(store.getState().edited).toBeNull();
  });

  it('is forgotten once nobody looks and everything is saved, not before', async () => {
    const { store, answer, onIdle } = setup();
    const leave = store.subscribe(() => {});
    store.change(nights(2));
    leave();
    expect(onIdle).not.toHaveBeenCalled();
    void store.flush();
    await answer({ ok: false, retry: false });
    expect(onIdle).not.toHaveBeenCalled();
    void store.flush();
    await answer(ok);
    expect(onIdle).toHaveBeenCalled();
  });

  it('sends what is waiting when the person signs out, and never as the next account', async () => {
    const { store, send, sent, answer, onIdle } = setup();
    store.change(nights(5));
    const leaving = sendRoutes();
    expect(sent(0)?.nights).toBe(5);
    await answer({ ok: false, retry: true });
    await leaving;
    dropRoutes();
    expect(store.getState().edited).toBeNull();
    expect(onIdle).toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(RETRY_DELAY * 2);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not hold the sign-out for a server that never answers', async () => {
    const { store, send } = setup();
    store.change(nights(5));
    const leaving = sendRoutes(1000);
    await jest.advanceTimersByTimeAsync(1000);
    await leaving;
    dropRoutes();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
