// The email adapters of @globetrot/mailer: Resend's HTTPS API (with a stand-in fetch) and the choice between it
// and SMTP. No real key and no real address: made-up values on reserved domains.
import type { EmailMessage } from '@globetrot/application';
import {
  createEmail,
  createResendEmail,
  EmailDeliveryError,
  RESEND_ENDPOINT,
} from '@globetrot/mailer';
import { afterEach, describe, expect, it, vi } from 'vitest';

const KEY = 're_test_not_a_real_key_0000';
const FROM = 'Globetrot <hello@example.test>';
const message: EmailMessage = {
  to: 'ana@example.test',
  template: 'verifyEmail',
  locale: 'pt-BR',
  data: {
    url: 'https://app.example.test/api/auth/verify-email?token=secret-token',
    name: 'Ana',
    expiresInHours: 24,
  },
};

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function fakeFetch(answer: () => Promise<Response> | Response) {
  const calls: Call[] = [];
  const call: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    return answer();
  };
  return { calls, call };
}

const failureOf = async (send: Promise<void>) => {
  try {
    await send;
  } catch (error) {
    return error as EmailDeliveryError;
  }
  throw new Error('expected the send to fail');
};

afterEach(() => vi.restoreAllMocks());

describe('Resend over HTTPS', () => {
  it('posts the rendered email with the key as a bearer token', async () => {
    const api = fakeFetch(() => new Response('{"id":"x"}', { status: 200 }));
    await createResendEmail({ from: FROM, apiKey: KEY }, { fetch: api.call }).send(message);
    expect(api.calls).toHaveLength(1);
    const { url, init } = api.calls[0]!;
    expect(url).toBe(RESEND_ENDPOINT);
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${KEY}`);
    expect(headers['content-type']).toBe('application/json');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ from: FROM, to: ['ana@example.test'] });
    expect(String(body.subject)).not.toBe('');
    expect(String(body.text)).toContain('secret-token');
    expect(String(body.html)).toContain('<html lang="pt-BR">');
    expect(body).not.toHaveProperty('headers');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends the one-click unsubscribe headers of a list email, the URL re-serialised', async () => {
    const api = fakeFetch(() => new Response('{}', { status: 200 }));
    await createResendEmail({ from: FROM, apiKey: KEY }, { fetch: api.call }).send({
      ...message,
      listUnsubscribe: 'https://app.example.test/v1/leads/unsubscribe?token=a.b',
    } as EmailMessage);
    const body = JSON.parse(String(api.calls[0]!.init.body)) as { headers: Record<string, string> };
    expect(body.headers).toEqual({
      'List-Unsubscribe': '<https://app.example.test/v1/leads/unsubscribe?token=a.b>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  });

  it.each([400, 401, 403, 422, 429, 500, 503])(
    'turns a %i into a code only, without reading what Resend said',
    async (status) => {
      const said = `{"message":"invalid to: ana@example.test with ${KEY}"}`;
      const response = new Response(said, { status });
      const read = vi.spyOn(response, 'json');
      const api = fakeFetch(() => response);
      const error = await failureOf(
        createResendEmail(
          { from: FROM, apiKey: KEY },
          { fetch: api.call, sleep: () => Promise.resolve() },
        ).send(message),
      );
      expect(error).toBeInstanceOf(EmailDeliveryError);
      expect(error.code).toBe(`RESEND_${status}`);
      expect(error.message).toBe(`email delivery failed (RESEND_${status})`);
      expect(read).not.toHaveBeenCalled();
      expect(`${error.message} ${error.stack ?? ''}`).not.toMatch(
        /ana@example\.test|re_test|token/,
      );
    },
  );

  it('gives up after the timeout with RESEND_TIMEOUT', async () => {
    const api = fakeFetch(() => new Promise<Response>(() => {}));
    const call: typeof fetch = (input, init) =>
      new Promise((_, reject) => {
        void api.call(input, init);
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    const error = await failureOf(
      createResendEmail({ from: FROM, apiKey: KEY }, { fetch: call, timeoutMs: 20 }).send(message),
    );
    expect(error.code).toBe('RESEND_TIMEOUT');
  });

  it('answers RESEND_NETWORK when Resend cannot be reached, without the cause’s text', async () => {
    const api = fakeFetch(() => {
      throw new TypeError(`fetch failed for ana@example.test`);
    });
    const error = await failureOf(
      createResendEmail({ from: FROM, apiKey: KEY }, { fetch: api.call }).send(message),
    );
    expect(error.code).toBe('RESEND_NETWORK');
    expect(error.message).not.toContain('ana@example.test');
  });

  it('logs nothing of its own', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const api = fakeFetch(
      () => new Response('{"message":"bad ana@example.test"}', { status: 422 }),
    );
    await failureOf(
      createResendEmail({ from: FROM, apiKey: KEY }, { fetch: api.call }).send(message),
    );
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});

/**
 * A clock that only moves when the adapter waits, and the waits it asked for. `frozen` never moves, so sends that
 * start together each show their whole wait from the same moment.
 */
function fakeTime({ frozen = false } = {}) {
  let t = 1_000_000;
  const waits: number[] = [];
  return {
    waits,
    now: () => t,
    sleep: (ms: number) => {
      waits.push(ms);
      if (!frozen) t += ms;
      return Promise.resolve();
    },
  };
}

/** A `Response` whose body records whether it was cancelled (the connection released) or read. */
function trackedResponse(status: number, headers: Record<string, string> = {}) {
  const seen = { cancelled: false, read: false };
  // A high-water mark of 0: nothing is pulled until someone reads.
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        seen.read = true;
        controller.enqueue(new TextEncoder().encode('{"message":"ana@example.test"}'));
        controller.close();
      },
      cancel() {
        seen.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { response: new Response(body, { status, headers }), seen };
}

describe('Resend: rate limit, retries and the connection (#218)', () => {
  const resend = (call: typeof fetch, time = fakeTime(), extra = {}) =>
    createResendEmail(
      { from: FROM, apiKey: KEY },
      { fetch: call, now: time.now, sleep: time.sleep, ...extra },
    );

  it('cancels the body of a success without reading it', async () => {
    const answer = trackedResponse(200);
    const api = fakeFetch(() => answer.response);
    await resend(api.call).send(message);
    expect(answer.seen).toEqual({ cancelled: true, read: false });
  });

  it('waits for Retry-After on a 429 and tries again, with the same idempotency key', async () => {
    const answers = [trackedResponse(429, { 'retry-after': '2' }), trackedResponse(200)];
    const api = fakeFetch(() => answers[api.calls.length - 1]!.response);
    const time = fakeTime();
    await resend(api.call, time).send(message);
    expect(api.calls).toHaveLength(2);
    expect(time.waits).toEqual([2000]);
    expect(answers[0]!.seen).toEqual({ cancelled: true, read: false });
    const keys = api.calls.map(
      (c) => (c.init.headers as Record<string, string>)['idempotency-key'],
    );
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(api.calls[1]!.init.body).toBe(api.calls[0]!.init.body);
  });

  it('reads Retry-After as an HTTP date, and waits one second without it', async () => {
    const time = fakeTime();
    const at = new Date(time.now() + 3000).toUTCString();
    const answers = [
      trackedResponse(429, { 'retry-after': at }),
      trackedResponse(429),
      trackedResponse(200),
    ];
    const api = fakeFetch(() => answers[api.calls.length - 1]!.response);
    await resend(api.call, time).send(message);
    expect(api.calls).toHaveLength(3);
    // An HTTP date has whole seconds, so the first wait is up to 3 s.
    expect(time.waits[0]).toBeGreaterThan(2000);
    expect(time.waits[0]).toBeLessThanOrEqual(3000);
    expect(time.waits[1]).toBe(1000);
  });

  it('stops after three attempts with RESEND_429', async () => {
    const api = fakeFetch(() => trackedResponse(429, { 'retry-after': '1' }).response);
    const time = fakeTime();
    const error = await failureOf(resend(api.call, time).send(message));
    expect(error.code).toBe('RESEND_429');
    expect(api.calls).toHaveLength(3);
    expect(time.waits).toEqual([1000, 1000]);
  });

  it('gives up at once when Retry-After is longer than ten seconds (a daily quota)', async () => {
    const api = fakeFetch(() => trackedResponse(429, { 'retry-after': '3600' }).response);
    const time = fakeTime();
    const error = await failureOf(resend(api.call, time).send(message));
    expect(error.code).toBe('RESEND_429');
    expect(api.calls).toHaveLength(1);
    expect(time.waits).toEqual([]);
  });

  it.each([500, 503, 422])('never retries a %i', async (status) => {
    const api = fakeFetch(() => trackedResponse(status, { 'retry-after': '1' }).response);
    const error = await failureOf(resend(api.call).send(message));
    expect(error.code).toBe(`RESEND_${status}`);
    expect(api.calls).toHaveLength(1);
  });

  it('never retries a timeout, which Resend may have accepted', async () => {
    let calls = 0;
    const call: typeof fetch = (_input, init) =>
      new Promise((_, reject) => {
        calls += 1;
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    const error = await failureOf(resend(call, fakeTime(), { timeoutMs: 20 }).send(message));
    expect(error.code).toBe('RESEND_TIMEOUT');
    expect(calls).toBe(1);
  });

  it('spaces sends to the configured rate, also when they start together', async () => {
    const api = fakeFetch(() => trackedResponse(200).response);
    const time = fakeTime({ frozen: true });
    const email = resend(api.call, time, { maxPerSecond: 2 });
    await Promise.all([1, 2, 3].map(() => email.send(message)));
    expect(api.calls).toHaveLength(3);
    // From the same moment: the first leaves at once, the second after 500 ms, the third after 1 s.
    expect(time.waits).toEqual([500, 1000]);
  });

  it('gives each email its own idempotency key', async () => {
    const api = fakeFetch(() => trackedResponse(200).response);
    const email = resend(api.call);
    await email.send(message);
    await email.send(message);
    const keys = api.calls.map(
      (c) => (c.init.headers as Record<string, string>)['idempotency-key'],
    );
    expect(new Set(keys).size).toBe(2);
  });

  it('holds the next send back after a 429, for the whole process', async () => {
    const answers = [
      trackedResponse(429, { 'retry-after': '2' }),
      trackedResponse(200),
      trackedResponse(200),
    ];
    const api = fakeFetch(() => answers[api.calls.length - 1]!.response);
    const time = fakeTime();
    const email = resend(api.call, time, { maxPerSecond: 4 });
    await email.send(message);
    const afterRetry = time.now();
    await email.send(message);
    expect(time.waits).toEqual([2000, 250]);
    expect(time.now()).toBe(afterRetry + 250);
  });
});

describe('choosing the transport', () => {
  const smtp = {
    host: 'localhost',
    port: 1,
    from: FROM,
    user: undefined,
    password: undefined,
  };

  it('uses Resend’s API when the key is set', async () => {
    const api = fakeFetch(() => new Response('{}', { status: 200 }));
    await createEmail({ ...smtp, resendApiKey: KEY }, { fetch: api.call }).send(message);
    expect(api.calls.map((c) => c.url)).toEqual([RESEND_ENDPOINT]);
  });

  it('uses SMTP without the key, and never calls Resend', async () => {
    const api = fakeFetch(() => new Response('{}', { status: 200 }));
    // Nothing listens on port 1: the SMTP attempt fails with a code, and Resend is not touched.
    const error = await failureOf(createEmail(smtp, { fetch: api.call }).send(message));
    expect(error).toBeInstanceOf(EmailDeliveryError);
    expect(error.code).not.toMatch(/^RESEND_/);
    expect(api.calls).toEqual([]);
  });
});
