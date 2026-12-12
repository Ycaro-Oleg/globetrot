import { catalogs, SUPPORTED_LOCALES } from '@globetrot/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Pricing } from './landing-pricing';

describe.each(SUPPORTED_LOCALES)('landing prices (%s)', (locale) => {
  const render = (waitlist: boolean) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
        <Pricing currency="USD" waitlist={waitlist} />
      </NextIntlClientProvider>,
    );

  it('leads each button to its own purchase while payments are open', () => {
    const html = render(false);
    expect(html).toContain('href="/signup?next=%2Fapp%2Fpass"');
    expect(html).not.toContain(catalogs[locale].plans.waitlistCta);
  });

  it('sends every button to the waitlist in waitlist mode (ADR-0045)', () => {
    const html = render(true);
    const links = [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].filter(
      (match) => match[1] !== '#phone',
    );
    // The pass, the free plan and Explorer (Voyager is offered in the app).
    expect(links).toHaveLength(3);
    for (const [, href, label] of links) {
      expect(href).toBe('/signup');
      expect(label).toBe(catalogs[locale].plans.waitlistCta);
    }
  });
});
