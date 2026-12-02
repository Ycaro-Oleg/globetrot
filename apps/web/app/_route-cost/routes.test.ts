import { estimatePlan, suggestPlan, toCurrencyCode, usualDays } from '@globetrot/domain';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/site-url', () => ({ siteOrigin: async () => 'https://globetrot.example' }));

import sitemap from '../sitemap';
import { COST_ROUTES, costRoute, costRoutePath, fromName, toName } from './routes';

describe('the "quanto custa" pages', () => {
  it('have one address each, and read as Portuguese', () => {
    expect(new Set(COST_ROUTES.map((route) => route.slug)).size).toBe(COST_ROUTES.length);
    expect(costRoute('fortaleza-sao-paulo')?.to.id).toBe('sao-paulo');
    expect(costRoute('fortaleza-marte')).toBeNull();
    expect(fromName(costRoute('rio-de-janeiro-sao-paulo')!)).toBe('do Rio de Janeiro');
    expect(toName(costRoute('sao-paulo-japao')!)).toBe('o Japão');
  });

  it('always include the way there', () => {
    for (const route of COST_ROUTES) {
      const plan = suggestPlan({
        destination: route.to.id,
        likes: [],
        days: usualDays(route.to),
        comfort: 'budget',
      })!;
      const { lines } = estimatePlan(plan, route.from, toCurrencyCode('BRL'))!;
      expect(['flight', 'bus'], route.slug).toContain(lines[0]!.kind);
    }
  });

  it('are in the sitemap', async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    for (const route of COST_ROUTES)
      expect(urls).toContain(`https://globetrot.example${costRoutePath(route)}`);
  });
});
