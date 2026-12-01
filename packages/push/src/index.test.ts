import { describe, expect, it } from 'vitest';
import { createExpoPush, EXPO_PUSH_URL } from './index';

const message = (n: number) => ({
  to: `ExponentPushToken[token${n}abcdefghij]`,
  title: 'Hi',
  body: 'Body',
});

describe('Expo push', () => {
  it('sends in batches of 100 and returns the tokens Expo no longer knows', async () => {
    const calls: { url: string; body: unknown[]; auth: string | undefined }[] = [];
    const push = createExpoPush({
      accessToken: 'secret',
      fetch: (async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { to: string }[];
        calls.push({ url, body, auth: (init.headers as Record<string, string>).authorization });
        return new Response(
          JSON.stringify({
            data: body.map((m) =>
              m.to.includes('token3')
                ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
                : { status: 'ok', id: 'x' },
            ),
          }),
        );
      }) as typeof fetch,
    });
    const result = await push.send(Array.from({ length: 150 }, (_, i) => message(i)));
    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toBe(EXPO_PUSH_URL);
    expect(calls[0]?.body).toHaveLength(100);
    expect(calls[0]?.auth).toBe('Bearer secret');
    expect(result.invalidTokens).toEqual(
      expect.arrayContaining(['ExponentPushToken[token3abcdefghij]']),
    );
  });

  it('fails with a code when Expo refuses the request', async () => {
    const push = createExpoPush({
      fetch: (async () => new Response('', { status: 503 })) as typeof fetch,
    });
    await expect(push.send([message(1)])).rejects.toMatchObject({ code: 'EXPO_503' });
  });
});
