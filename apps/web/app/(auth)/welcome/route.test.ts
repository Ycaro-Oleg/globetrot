import { beforeEach, describe, expect, it, vi } from 'vitest';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));

import { EVENTS_COOKIE, parsePendingEvents } from '../../../lib/analytics';
import { GET } from './route';

describe('the first page of a Google sign-up', () => {
  beforeEach(() => jar.clear());

  it('counts the sign-up for the next page and goes on to where the person was headed', async () => {
    const response = await GET(new Request('https://globetrot.com.br/welcome?next=%2Fapp%2Fstart'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('/app/start');
    expect(parsePendingEvents(jar.get(EVENTS_COOKIE))).toEqual([
      { event: 'sign_up', once: 'google' },
    ]);
  });

  it('sends to a path, never to the request’s host (the proxy’s internal one), and never off the site', async () => {
    const inside = await GET(new Request('https://0.0.0.0:3000/welcome?next=%2Fapp%2Fstart'));
    expect(inside.headers.get('location')).toBe('/app/start');
    const response = await GET(
      new Request('https://globetrot.com.br/welcome?next=https%3A%2F%2Fevil.example'),
    );
    expect(response.headers.get('location')).toBe('/app');
  });
});
