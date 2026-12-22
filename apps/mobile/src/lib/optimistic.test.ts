import { QueryClient } from '@tanstack/react-query';
import { startWrite } from './optimistic';

type Ticks = Record<string, boolean>;
const key = ['lists', 't1'];
const tick = (name: string) => (now: Ticks) => ({ ...now, [name]: true });

describe('writes on their way at the same time', () => {
  let client: QueryClient;
  const drawn = () => client.getQueryData<Ticks>(key);
  beforeEach(() => {
    client = new QueryClient();
    client.setQueryData<Ticks>(key, { a: false, b: false });
    jest.spyOn(client, 'invalidateQueries');
  });

  it('takes every one back when all fail, and asks the server once', () => {
    const first = startWrite(client, key, tick('a'));
    const second = startWrite(client, key, tick('b'));
    expect(drawn()).toEqual({ a: true, b: true });
    first();
    expect(drawn()).toEqual({ a: false, b: true });
    expect(client.invalidateQueries).not.toHaveBeenCalled();
    second();
    expect(drawn()).toEqual({ a: false, b: false });
    expect(client.invalidateQueries).toHaveBeenCalledTimes(1);
  });

  it('keeps the later tap when an answer does not know about it', () => {
    const first = startWrite(client, key, tick('a'));
    const second = startWrite(client, key, tick('b'));
    first({ a: true, b: false });
    expect(drawn()).toEqual({ a: true, b: true });
    second({ a: true, b: true });
    expect(drawn()).toEqual({ a: true, b: true });
    expect(client.invalidateQueries).not.toHaveBeenCalled();
  });

  it('writes nothing into a cache emptied by a sign-out', () => {
    const settle = startWrite(client, key, tick('a'));
    client.clear();
    settle({ a: true, b: false });
    expect(drawn()).toBeUndefined();
  });
});
