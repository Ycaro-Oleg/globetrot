import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  analyticsConfig,
  metaPageView,
  metaPixelLoader,
  plausiblePayload,
  posthogConfig,
} from './analytics';

/**
 * Every sink that receives an address (PostHog, Plausible, the Meta Pixel, Sentry in the browser and on the server)
 * gets it through the scrubber in `lib/safe-url.ts`, or, for the Pixel, gets nothing from an address that shows a
 * secret (`docs/engineering/analytics.md#what-leaves-in-an-address`).
 */

const { init } = vi.hoisted(() => ({ init: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ init, captureRequestError: vi.fn() }));

const INVITE = 'aB3dE5fG7hJ9kL1mN3pQ5r';
const TRIP = '0190b7e2-3c4d-7e5f-8a9b-0c1d2e3f4a5b';
const LEAKS = new RegExp(`${INVITE}|${TRIP}|203\\.0\\.113\\.7`);

describe('PostHog', () => {
  it('starts with posthogConfig, whose before_send scrubs every address and drops the title', () => {
    const component = readFileSync(new URL('../app/analytics.tsx', import.meta.url), 'utf8');
    expect(component).toMatch(/posthog\.init\(posthogKey, posthogConfig\(posthogHost, granted\)\)/);
    const before = posthogConfig('https://eu.i.posthog.com', true).before_send as (
      event: unknown,
    ) => unknown;
    const sent = before({
      event: '$pageview',
      properties: {
        $current_url: `https://globetrot.com.br/app/invite/${INVITE}`,
        $pathname: `/app/invite/${INVITE}`,
        $referrer: `https://globetrot.com.br/login?next=%2Fapp%2Ftrips%2F${TRIP}`,
        $prev_pageview_pathname: `/app/trips/${TRIP}`,
        title: 'Lisbon with Ana · Globetrot',
      },
    });
    expect(JSON.stringify(sent)).not.toMatch(LEAKS);
    expect(JSON.stringify(sent)).not.toContain('Lisbon');
  });
});

describe('Plausible', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is never given a script tag: each pageview and event is sent from lib/analytics.ts', () => {
    const component = readFileSync(new URL('../app/analytics.tsx', import.meta.url), 'utf8');
    expect(component).not.toContain("from 'next/script'");
    expect(component).toContain("sendToPlausible('pageview')");
  });

  it('receives the scrubbed address and referrer', () => {
    const payload = plausiblePayload(
      'pageview',
      'globetrot.com.br',
      {
        href: `https://globetrot.com.br/login?next=${encodeURIComponent(`/app/invite/${INVITE}`)}`,
        referrer: `https://globetrot.com.br/app/trips/${TRIP}`,
      },
      'en',
    );
    expect(payload).toEqual({
      n: 'pageview',
      u: 'https://globetrot.com.br/login?next=/app/invite/:token',
      d: 'globetrot.com.br',
      r: 'https://globetrot.com.br/app/trips/:id',
      p: { locale: 'en' },
    });
  });

  it('posts to plausible.io, or to the host of a self-hosted Plausible', () => {
    expect(analyticsConfig().plausibleEndpoint).toBe('https://plausible.io/api/event');
    vi.stubEnv(
      'NEXT_PUBLIC_PLAUSIBLE_SRC',
      'https://stats.example.com/js/script.pageview-props.js',
    );
    expect(analyticsConfig().plausibleEndpoint).toBe('https://stats.example.com/api/event');
  });
});

describe('the Meta Pixel', () => {
  let href: string;
  let referrer: string;
  let fbq: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    href = 'https://globetrot.com.br/';
    referrer = '';
    fbq = vi.fn();
    vi.stubGlobal('window', {
      fbq,
      location: {
        get href() {
          return href;
        },
      },
    });
    vi.stubGlobal('document', {
      cookie: 'globetrot.consent=granted',
      get referrer() {
        return referrer;
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('loads without sending anything by itself: no PageView, none on history changes, no automatic events', () => {
    const loader = metaPixelLoader('1234567890');
    expect(loader).toContain('fbq.disablePushState=true');
    expect(loader).toContain("fbq('set','autoConfig',false,'1234567890');fbq('init','1234567890')");
    expect(loader).not.toContain('PageView');
  });

  it('counts a page only when neither its address nor its referrer shows a secret', () => {
    metaPageView();
    href = `https://globetrot.com.br/t/${INVITE}`;
    metaPageView();
    href = `https://globetrot.com.br/login?next=${encodeURIComponent(`/app/invite/${INVITE}`)}`;
    metaPageView();
    href = 'https://globetrot.com.br/app/today';
    referrer = `https://globetrot.com.br/app/trips/${TRIP}`;
    metaPageView();
    expect(fbq.mock.calls).toEqual([['track', 'PageView']]);
  });
});

/** One event as a Sentry SDK could build it on an invite link: the token, a trip id and an IP address everywhere. */
const leakyEvent = () => ({
  message: `could not load /app/trips/${TRIP}`,
  transaction: `/app/invite/${INVITE}`,
  request: {
    url: `https://globetrot.com.br/app/invite/${INVITE}`,
    headers: {
      'User-Agent': 'Mozilla/5.0',
      Referer: `https://globetrot.com.br/app/trips/${TRIP}`,
      'next-url': `/app/trips/${TRIP}`,
    },
    cookies: { 'globetrot.selected_trip': TRIP },
  },
  user: { ip_address: '203.0.113.7' },
  contexts: { nextjs: { request_path: `/login?next=%2Fapp%2Finvite%2F${INVITE}` } },
  breadcrumbs: [
    { category: 'navigation', data: { from: `/app/trips/${TRIP}`, to: `/app/invite/${INVITE}` } },
  ],
});

interface SentryOptions {
  readonly tracesSampleRate: number;
  readonly dataCollection: Record<string, unknown>;
  readonly beforeSend: (event: unknown) => unknown;
  readonly beforeBreadcrumb: (breadcrumb: unknown) => unknown;
}

function expectScrubbing(options: SentryOptions) {
  expect(options.tracesSampleRate).toBe(0);
  expect(options.dataCollection).toMatchObject({
    userInfo: false,
    cookies: false,
    urlQueryParams: false,
  });
  expect(JSON.stringify(options.beforeSend(leakyEvent()))).not.toMatch(LEAKS);
  const crumb = { category: 'fetch', data: { url: `/v1/invites/${INVITE}`, method: 'GET' } };
  expect(options.beforeBreadcrumb(crumb)).toEqual({
    category: 'fetch',
    data: { url: '/v1/invites/:token', method: 'GET' },
  });
}

describe('Sentry', () => {
  beforeEach(() => {
    init.mockClear();
    vi.resetModules();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('in the browser (instrumentation-client.ts) scrubs every event and breadcrumb', async () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://public@o1.ingest.sentry.io/2');
    await import('../instrumentation-client');
    await vi.waitFor(() => expect(init).toHaveBeenCalledTimes(1));
    expectScrubbing(init.mock.calls[0]![0] as SentryOptions);
  });

  it('on the server (instrumentation.ts) scrubs every event and breadcrumb', async () => {
    vi.stubEnv('SENTRY_DSN', 'https://public@o1.ingest.sentry.io/2');
    const { register } = await import('../instrumentation');
    await register();
    expect(init).toHaveBeenCalledTimes(1);
    expectScrubbing(init.mock.calls[0]![0] as SentryOptions);
  });
});
