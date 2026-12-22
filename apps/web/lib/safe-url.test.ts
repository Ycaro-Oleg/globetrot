import { describe, expect, it } from 'vitest';
import { prepareEvent } from './analytics';
import {
  carriesToken,
  exposesSecret,
  safeUrl,
  scrubBreadcrumb,
  scrubErrorEvent,
  scrubPath,
  scrubText,
  scrubUrls,
} from './safe-url';

/** A list or reset token (query string). */
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123';
/** An invite token or a share slug: `newToken()`, 22 base64url characters. */
const INVITE = 'aB3dE5fG7hJ9kL1mN3pQ5r';
const SLUG = 'Zx8_Yw7-Vu6Ts5Rq4Po3Nm';
/** A trip id, a community post id: UUIDs. */
const TRIP = '0190b7e2-3c4d-7e5f-8a9b-0c1d2e3f4a5b';
const POST = '0190b7e2-aaaa-7bbb-8ccc-0123456789ab';
const SECRETS = new RegExp([TOKEN, INVITE, SLUG, TRIP, POST, 'ana.souza'].join('|'));

describe('scrubPath', () => {
  it('replaces the invite token, the trip id, the share slug, the post id and the handle in page paths', () => {
    expect(scrubPath(`/app/invite/${INVITE}`)).toBe('/app/invite/:token');
    expect(scrubPath(`/app/trips/${TRIP}`)).toBe('/app/trips/:id');
    expect(scrubPath(`/t/${SLUG}`)).toBe('/t/:slug');
    expect(scrubPath(`/t/${SLUG}/story`)).toBe('/t/:slug/story');
    expect(scrubPath(`/app/community/p/${POST}`)).toBe('/app/community/p/:id');
    expect(scrubPath('/app/community/u/ana.souza')).toBe('/app/community/u/:handle');
  });

  it('replaces them in the API paths that requests and breadcrumbs carry, ids at any depth', () => {
    expect(scrubPath(`/v1/invites/${INVITE}`)).toBe('/v1/invites/:token');
    expect(scrubPath(`/v1/shared/${SLUG}`)).toBe('/v1/shared/:slug');
    expect(scrubPath(`/v1/trips/${TRIP}/expenses/${POST}`)).toBe('/v1/trips/:id/expenses/:id');
    expect(scrubPath('/v1/community/people/ana.souza/follow')).toBe(
      '/v1/community/people/:handle/follow',
    );
    expect(scrubPath(`/api/auth/reset-password/${TOKEN}`)).toBe('/api/auth/reset-password/:token');
  });

  it('keeps every page that names nothing, so page counts stay readable', () => {
    for (const path of [
      '/',
      '/app',
      '/app/trips',
      '/app/trips/',
      '/app/community',
      '/itineraries/portugal',
      '/roteiros/japao-10-dias',
      '/list/confirm',
      '/v1/trips/from-example',
      '/pwa-icon/192',
    ]) {
      expect(scrubPath(path)).toBe(path);
    }
  });
});

describe('safeUrl', () => {
  it('drops every query parameter but utm_* and next, and the fragment', () => {
    expect(
      safeUrl(`https://globetrot.com.br/list/confirm?token=${TOKEN}&lang=pt-BR&utm_source=x#top`),
    ).toBe('https://globetrot.com.br/list/confirm?utm_source=x');
    expect(safeUrl(`/list/unsubscribe?token=${TOKEN}`)).toBe('/list/unsubscribe');
    expect(safeUrl('https://globetrot.com.br/')).toBe('https://globetrot.com.br/');
  });

  it('scrubs the path, absolute or not', () => {
    expect(safeUrl(`https://globetrot.com.br/app/invite/${INVITE}?status=error`)).toBe(
      'https://globetrot.com.br/app/invite/:token',
    );
    expect(safeUrl(`/app/trips/${TRIP}?paid=trip-pass`)).toBe('/app/trips/:id');
  });

  it('keeps next, scrubbed the same way, nested or not', () => {
    const invite = encodeURIComponent(`/app/invite/${INVITE}`);
    expect(safeUrl(`https://globetrot.com.br/login?next=${invite}`)).toBe(
      'https://globetrot.com.br/login?next=/app/invite/:token',
    );
    expect(safeUrl(`/email-verified?next=${encodeURIComponent(`/app/trips/${TRIP}?tab=x`)}`)).toBe(
      '/email-verified?next=/app/trips/:id',
    );
    const nested = `/signup?next=${encodeURIComponent(`/login?next=${invite}`)}&utm_source=x`;
    expect(safeUrl(nested)).toBe('/signup?next=/login%3Fnext%3D/app/invite/:token&utm_source=x');
    expect(safeUrl('/login?next=https%3A%2F%2Fevil.example%2Fx')).toBe('/login');
  });

  it('keeps what is not an address as it is', () => {
    expect(safeUrl('$direct')).toBe('$direct');
    expect(safeUrl('')).toBe('');
  });
});

describe('scrubText', () => {
  it('scrubs every address quoted in a text and keeps the words', () => {
    expect(scrubText(`GET /app/invite/${INVITE}`)).toBe('GET /app/invite/:token');
    expect(
      scrubText(`could not load https://globetrot.com.br/t/${SLUG}?lang=pt-BR, retrying`),
    ).toBe('could not load https://globetrot.com.br/t/:slug, retrying');
    expect(scrubText('GET /app/trips/[id]')).toBe('GET /app/trips/:id');
    expect(scrubText('no address here')).toBe('no address here');
  });
});

describe('carriesToken', () => {
  it('names the list pages and the password reset, nothing else', () => {
    expect(carriesToken('/list/confirm')).toBe(true);
    expect(carriesToken('/list/unsubscribe')).toBe(true);
    expect(carriesToken('/reset-password')).toBe(true);
    expect(carriesToken('/')).toBe(false);
    expect(carriesToken('/itineraries/portugal')).toBe(false);
    expect(carriesToken('/listing')).toBe(false);
  });
});

describe('exposesSecret (the Meta Pixel sends nothing then)', () => {
  it('holds for a secret in the path, in next, in a token page, a token or referral parameter, or an id', () => {
    for (const url of [
      `https://globetrot.com.br/app/invite/${INVITE}`,
      `/app/trips/${TRIP}`,
      `/t/${SLUG}`,
      '/app/community/u/ana.souza',
      `/login?next=${encodeURIComponent(`/app/invite/${INVITE}`)}`,
      `/email-verified?next=${encodeURIComponent(`/t/${SLUG}`)}`,
      `/list/confirm?token=${TOKEN}`,
      '/list/unsubscribe',
      `/reset-password?token=${TOKEN}`,
      '/?ref=Ab12Cd34',
      `/app/trips?confirmDelete=${TRIP}`,
      '/pra-onde-da?de=recife&guardo=400',
      '/where-can-i-go?from=london&saved=900',
    ]) {
      expect(exposesSecret(url), url).toBe(true);
    }
  });

  it('does not hold for a plain page, a campaign link or an outside referrer', () => {
    for (const url of [
      '',
      '/',
      'https://globetrot.com.br/?utm_source=meta&utm_campaign=launch&fbclid=IwAR3kZx9QwErTyUiOp_AsDfGhJkL',
      '/itineraries/portugal?currency=EUR',
      '/app/trips?filter=archived',
      '/login?next=%2Fapp%2Ftoday',
      'https://www.google.com/',
      'https://t.co/AbC123',
    ]) {
      expect(exposesSecret(url), url).toBe(false);
    }
  });
});

describe('PostHog events never carry a token, a trip id or a handle', () => {
  it('cleans the current address, the referrer and the first-visit addresses, in $set_once too', () => {
    const url = `https://globetrot.com.br/list/confirm?token=${TOKEN}&lang=en`;
    const event = prepareEvent(
      {
        event: '$pageview',
        properties: {
          $current_url: url,
          $referrer: `https://globetrot.com.br/reset-password?token=${TOKEN}`,
          $initial_current_url: url,
          $session_entry_url: url,
          $pathname: '/list/confirm',
          $set_once: { $initial_current_url: url, $initial_referrer: '$direct' },
        },
        $set_once: { $initial_current_url: url },
      },
      false,
      'en',
    );
    expect(JSON.stringify(event)).not.toContain(TOKEN);
    expect(event?.properties).toMatchObject({
      $current_url: 'https://globetrot.com.br/list/confirm',
      $pathname: '/list/confirm',
      $set_once: { $initial_referrer: '$direct' },
      locale: 'en',
    });
  });

  it('cleans every path property: the page, the first page, the session entry and the previous page', () => {
    const invite = `https://globetrot.com.br/app/invite/${INVITE}`;
    const event = prepareEvent(
      {
        event: '$pageview',
        properties: {
          $current_url: `https://globetrot.com.br/login?next=${encodeURIComponent(`/app/invite/${INVITE}`)}`,
          $pathname: '/login',
          $referrer: `https://globetrot.com.br/t/${SLUG}`,
          $session_entry_url: invite,
          $session_entry_pathname: `/app/invite/${INVITE}`,
          $prev_pageview_pathname: `/app/trips/${TRIP}`,
          title: 'Lisbon with Ana · Globetrot',
          $set_once: {
            $initial_pathname: `/app/community/u/ana.souza`,
            $initial_current_url: invite,
          },
        },
        $set: { $current_url: invite, $pathname: `/app/community/p/${POST}` },
      },
      false,
      'pt-BR',
    );
    expect(JSON.stringify(event)).not.toMatch(SECRETS);
    expect(event?.properties).toEqual({
      $current_url: 'https://globetrot.com.br/login?next=/app/invite/:token',
      $pathname: '/login',
      $referrer: 'https://globetrot.com.br/t/:slug',
      $session_entry_url: 'https://globetrot.com.br/app/invite/:token',
      $session_entry_pathname: '/app/invite/:token',
      $prev_pageview_pathname: '/app/trips/:id',
      $set_once: {
        $initial_pathname: '/app/community/u/:handle',
        $initial_current_url: 'https://globetrot.com.br/app/invite/:token',
      },
      locale: 'pt-BR',
    });
  });

  it('keeps the campaign tags, and leaves values that are not addresses alone', () => {
    const when = new Date('2026-11-30T12:00:00Z');
    expect(
      scrubUrls({
        $current_url: 'https://globetrot.com.br/?utm_source=x&interno=1',
        timestamp: when,
      }),
    ).toEqual({ $current_url: 'https://globetrot.com.br/?utm_source=x', timestamp: when });
  });
});

describe('Sentry events never carry a token, a trip id or anything about the person', () => {
  it('cleans the page address, the query string, the Referer and the breadcrumbs', () => {
    const event = scrubErrorEvent({
      message: 'boom',
      request: {
        url: `https://globetrot.com.br/list/confirm?token=${TOKEN}`,
        query_string: `token=${TOKEN}`,
        headers: { Referer: `https://globetrot.com.br/list/unsubscribe?token=${TOKEN}` },
      },
      breadcrumbs: [
        { category: 'navigation', data: { from: `/list/confirm?token=${TOKEN}`, to: '/' } },
        { category: 'fetch', data: { url: `/v1/leads/confirm?token=${TOKEN}`, method: 'POST' } },
        { category: 'console', message: 'hello' },
      ],
    });
    expect(JSON.stringify(event)).not.toContain(TOKEN);
    expect(event.request).toEqual({
      url: 'https://globetrot.com.br/list/confirm',
      headers: { Referer: 'https://globetrot.com.br/list/unsubscribe' },
    });
    expect(event.message).toBe('boom');
    expect(event.breadcrumbs?.[1]?.data).toEqual({ url: '/v1/leads/confirm', method: 'POST' });
  });

  it('cleans what a server event carries: Next request path, transaction, cookies, headers, user', () => {
    const event = scrubErrorEvent({
      message: `could not render /app/trips/${TRIP}`,
      transaction: `GET /app/invite/${INVITE}`,
      request: {
        url: `https://globetrot.com.br/login?next=${encodeURIComponent(`/app/invite/${INVITE}`)}`,
        method: 'GET',
        cookies: { 'globetrot.selected_trip': TRIP, 'better-auth.session_token': '[Filtered]' },
        data: { title: 'Lisbon with Ana' },
        headers: {
          'user-agent': 'Mozilla/5.0',
          referer: `https://globetrot.com.br/t/${SLUG}`,
          'next-url': `/app/trips/${TRIP}`,
          'next-router-state-tree': encodeURIComponent(
            `["",{"children":["invite",["token","${INVITE}","d"]]}]`,
          ),
          'x-forwarded-for': '203.0.113.7',
          cookie: `globetrot.selected_trip=${TRIP}`,
        },
      },
      user: { ip_address: '203.0.113.7' },
      contexts: {
        nextjs: {
          request_path: `/app/invite/${INVITE}?status=error`,
          router_path: '/app/invite/[token]',
        },
      },
      exception: { values: [{ type: 'Error', value: `GET /v1/trips/${TRIP}/budget failed` }] },
      breadcrumbs: [
        {
          category: 'navigation',
          data: { from: `/app/invite/${INVITE}`, to: `/app/trips/${TRIP}` },
        },
        { category: 'http', data: { url: `http://api.internal:4000/v1/invites/${INVITE}` } },
        {
          category: 'console',
          message: `opened /t/${SLUG}`,
          data: { arguments: [`opened /t/${SLUG}`, 2] },
        },
      ],
    });
    expect(JSON.stringify(event)).not.toMatch(SECRETS);
    expect(JSON.stringify(event)).not.toContain('203.0.113.7');
    expect(event.request).toEqual({
      url: 'https://globetrot.com.br/login?next=/app/invite/:token',
      method: 'GET',
      headers: { 'user-agent': 'Mozilla/5.0', referer: 'https://globetrot.com.br/t/:slug' },
    });
    expect(event).not.toHaveProperty('user');
    expect(event.transaction).toBe('GET /app/invite/:token');
    expect(event.message).toBe('could not render /app/trips/:id');
    expect(event.contexts.nextjs).toEqual({
      request_path: '/app/invite/:token',
      router_path: '/app/invite/[token]',
    });
    expect(event.exception.values[0]?.value).toBe('GET /v1/trips/:id/budget failed');
    expect(event.breadcrumbs.map((crumb) => crumb.data)).toEqual([
      { from: '/app/invite/:token', to: '/app/trips/:id' },
      { url: 'http://api.internal:4000/v1/invites/:token' },
      { arguments: ['opened /t/:slug', 2] },
    ]);
  });

  it('leaves a breadcrumb without data or address alone', () => {
    const crumb = { category: 'ui.click', message: 'button' };
    expect(scrubBreadcrumb(crumb)).toBe(crumb);
  });
});
