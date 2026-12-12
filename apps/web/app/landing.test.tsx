import { catalogs, SUPPORTED_LOCALES, type SupportedLocale } from '@globetrot/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// The server action only matters on submit; keep `next/headers` out of the render test.
vi.mock('./actions', () => ({ setScaffoldLocale: vi.fn() }));

import { Landing } from './landing';

function render(locale: SupportedLocale): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
      <Landing />
    </NextIntlClientProvider>,
  );
}

/** What a reader sees: markup and React's inline form-replay script (which contains `$$`) removed. */
function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The pressed state of the language button whose submitted value is `value`. */
function pressed(html: string, value: string): string | undefined {
  const button = new RegExp(`<button[^>]*value="${value}"[^>]*>`).exec(html)?.[0];
  return button && /aria-pressed="(true|false)"/.exec(button)?.[1];
}

describe('Globetrot landing page', () => {
  it.each(SUPPORTED_LOCALES)('renders its copy from the shared %s catalog', (locale) => {
    const html = render(locale);
    const copy = catalogs[locale].landing;
    const headline = copy.heroTitle.replace('<accent>', '').replace('</accent>', '');
    expect(visibleText(html)).toContain(headline);
    expect(visibleText(html)).toContain(copy.heroLead);
    expect(html).toContain(`aria-label="${catalogs[locale].auth.language}"`);
    expect(html).toContain('href="/signup"');
    expect(html).toContain('href="/login"');
    for (const key of ['step1Title', 'step2Title', 'step3Title', 'pipTitle', 'faq5Q'] as const) {
      expect(visibleText(html)).toContain(copy[key]);
    }
    expect(html).not.toMatch(/landing\.[a-zA-Z.]+/);
  });

  it.each(SUPPORTED_LOCALES)(
    'offers planning before sign-up and a direct map demo (%s)',
    (locale) => {
      const html = render(locale);
      const hero = html.slice(0, html.indexOf('<main>'));
      expect(hero).toContain('/rio-halftone.webp');
      expect(hero).toContain(catalogs[locale].landing.heroNote);
      expect(hero.match(/href="#planner"/g)).toHaveLength(2);
      expect(hero).toContain('href="#see"');
      expect(hero).not.toContain('href="/signup');
      expect(html.indexOf('id="planner"')).toBeLessThan(html.indexOf('id="see"'));
      expect(html.indexOf('id="see"')).toBeLessThan(html.indexOf('id="pricing"'));
    },
  );

  it('shows different copy per locale', () => {
    expect(render('en')).not.toBe(render('pt-BR'));
    expect(catalogs.en.landing.heroTitle).not.toBe(catalogs['pt-BR'].landing.heroTitle);
  });

  it.each([
    ['en', 'true', 'false'],
    ['pt-BR', 'false', 'true'],
  ] as const)('marks the active language button when the locale is %s', (locale, en, ptBR) => {
    const html = render(locale);
    expect(pressed(html, 'en')).toBe(en);
    expect(pressed(html, 'pt-BR')).toBe(ptBR);
  });

  it('has one coral call to action in the hero, the Pip demo and the FAQ as native disclosures', () => {
    const html = render('en');
    expect(visibleText(html)).toContain(catalogs.en.landing.approve);
    expect(html.match(/<details/g)).toHaveLength(7);
    expect(html).toContain('/world-halftone-sea.svg');
  });

  it.each(SUPPORTED_LOCALES)(
    'asks one question at a time, starting with where to go (%s)',
    (locale) => {
      const html = render(locale);
      const copy = catalogs[locale].landing.suggest;
      const text = visibleText(html);
      expect(text).toContain(copy.title);
      expect(text).toContain(copy.step.replace('{n}', '1').replace('{total}', '4'));
      expect(text).toContain(copy.next);
      expect(text).not.toContain(copy.stepMoney);
      // In Portuguese the destinations in Brazil come first.
      expect(html).toMatch(
        locale === 'en'
          ? /aria-pressed="true"[^>]*><strong>Japan<\/strong>/
          : /aria-pressed="true"[^>]*><strong>São Paulo<\/strong>/,
      );
    },
  );

  it.each(SUPPORTED_LOCALES)(
    'closes with a call to action and the questions that hold people back (%s)',
    (locale) => {
      const text = visibleText(render(locale));
      const copy = catalogs[locale].landing;
      for (const key of ['closeTitle', 'faq1Q', 'faq2Q', 'faq3Q', 'faq6Q'] as const) {
        expect(text).toContain(copy[key]);
      }
      expect(text).not.toContain('Most popular');
    },
  );

  it('prices three trips, each leading to its public itinerary, with one in Brazil in Portuguese', () => {
    for (const address of ['portugal', 'japan', 'paris'])
      expect(render('en')).toContain(`href="/itineraries/${address}"`);
    const html = render('pt-BR');
    expect(html).toContain('href="/roteiros/sao-paulo"');
    expect(visibleText(html)).toMatch(/≈ R\$\s?[\d.]+ por pessoa/);
  });

  it('shows how it works on a real estimate: Fortaleza to São Paulo, saving R$600 a month', () => {
    const text = visibleText(render('pt-BR'));
    expect(text).toContain('Fortaleza');
    expect(text).toMatch(/Total R\$\s?2\.780/);
  });

  it.each(SUPPORTED_LOCALES)(
    'offers the trip pass first, then the free plan and Explorer with the year picked (%s)',
    (locale) => {
      const html = render(locale);
      const text = visibleText(html);
      const plans = catalogs[locale].plans;
      for (const name of ['free', 'explorer', 'pass'] as const)
        expect(text).toContain(plans[name].name);
      expect(text).not.toContain(plans.voyager.name);
      expect(html.indexOf('id="pass-title"')).toBeLessThan(html.indexOf(plans.annual));
      expect(html).toMatch(new RegExp(`aria-pressed="true"[^>]*>${plans.annual}`));
      // The month's price, the whole payment under it and what the month costs without the year.
      for (const amount of locale === 'en'
        ? ['$0', '$3.33', '$39.99', '$4.99', '$9.99']
        : ['R$ 0', 'R$ 9,91', 'R$ 119,00', 'R$ 14,90', 'R$ 49,00'])
        expect(text.replace(/\u00a0/g, ' ')).toContain(amount);
      expect(text).not.toMatch(/placeholder|provisório/i);
    },
  );

  it.each(SUPPORTED_LOCALES)(
    'every price has a button that leads to its own purchase, with no currency to pick (%s)',
    (locale) => {
      const html = render(locale).replace(/&amp;/g, '&');
      for (const path of ['/app/plan?plan=explorer&interval=year', '/app/pass'])
        expect(html).toContain(`href="/signup?next=${encodeURIComponent(path)}"`);
      expect(html).not.toMatch(/<button[^>]*>(USD|BRL)<\/button>/);
    },
  );

  it.each(SUPPORTED_LOCALES)(
    'keeps a box for the live map, loaded when it comes into view, with the photo credits (%s)',
    (locale) => {
      const html = render(locale);
      const live = catalogs[locale].landing.liveDemo;
      expect(html).toContain(`aria-label="${live.map}"`);
      expect(visibleText(html)).toContain(live.loading);
      expect(visibleText(html)).toContain(live.credits);
      expect(html).toContain('https://commons.wikimedia.org/wiki/File:Sensoji_2023.jpg');
    },
  );

  it('has no interest list form until FEATURE_INTEREST_LIST is "true"', () => {
    expect(process.env.FEATURE_INTEREST_LIST).toBeUndefined();
    expect(render('en')).not.toContain('data-interest-list');
    vi.stubEnv('FEATURE_INTEREST_LIST', 'on');
    expect(render('en')).not.toContain('data-interest-list');
    vi.stubEnv('FEATURE_INTEREST_LIST', 'true');
    const html = render('en');
    expect(html).toContain('data-interest-list');
    expect(visibleText(html)).toContain(catalogs.en.interestList.title);
    vi.unstubAllEnvs();
  });

  it('shows every amount in the currency of its language, never both', () => {
    expect(visibleText(render('en'))).not.toMatch(/R\$/);
    expect(visibleText(render('pt-BR')).replace(/R\$/g, '')).not.toMatch(/\$\s?\d/);
  });
});
