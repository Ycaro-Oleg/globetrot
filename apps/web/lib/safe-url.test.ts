import { describe, expect, it } from 'vitest';
import { prepareEvent } from './analytics';
import { carriesToken, safeUrl, scrubBreadcrumb, scrubErrorEvent, scrubUrls } from './safe-url';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123';

describe('safeUrl', () => {
  it('drops every query parameter but utm_*, and the fragment', () => {
    expect(
      safeUrl(`https://globetrot.com.br/list/confirm?token=${TOKEN}&lang=pt-BR&utm_source=x#top`),
    ).toBe('https://globetrot.com.br/list/confirm?utm_source=x');
    expect(safeUrl(`/list/unsubscribe?token=${TOKEN}`)).toBe('/list/unsubscribe');
    expect(safeUrl('https://globetrot.com.br/')).toBe('https://globetrot.com.br/');
  });

  it('keeps what is not an address as it is', () => {
    expect(safeUrl('$direct')).toBe('$direct');
    expect(safeUrl('')).toBe('');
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

describe('PostHog events never carry a token', () => {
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

  it('keeps the campaign tags', () => {
    expect(scrubUrls({ $current_url: 'https://globetrot.com.br/?utm_source=x&interno=1' })).toEqual(
      { $current_url: 'https://globetrot.com.br/?utm_source=x' },
    );
  });
});

describe('Sentry events never carry a token', () => {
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

  it('leaves a breadcrumb without data alone', () => {
    const crumb = { category: 'ui.click', message: 'button' };
    expect(scrubBreadcrumb(crumb)).toBe(crumb);
  });
});
