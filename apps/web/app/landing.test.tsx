import { catalogs, SUPPORTED_LOCALES, type SupportedLocale } from '@globetrot/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// The server action only matters on submit; keep `next/headers` out of the render test.
vi.mock('./actions', () => ({ setScaffoldLocale: vi.fn() }));

import { Landing } from './landing';

function render(locale: SupportedLocale, currency = 'USD'): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
      <Landing currency={currency} />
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
    expect(html.match(/<details/g)).toHaveLength(6);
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
    const html = render('pt-BR', 'BRL');
    expect(html).toContain('href="/roteiros/sao-paulo"');
    expect(visibleText(html)).toMatch(/≈ R\$\s?[\d.]+ por pessoa/);
  });

  it('shows how it works on a real estimate: Fortaleza to São Paulo, saving R$600 a month', () => {
    const text = visibleText(render('pt-BR', 'BRL'));
    expect(text).toContain('Fortaleza');
    expect(text).toMatch(/Total R\$\s?2\.780/);
  });

  it.each(SUPPORTED_LOCALES)(
    'shows the free plan, the two paid plans and the trip pass at their real prices, in US dollars when it starts in them (%s)',
    (locale) => {
      const text = visibleText(render(locale));
      const plans = catalogs[locale].plans;
      expect(text).toContain(plans.free.name);
      expect(text).toMatch(locale === 'en' ? /\$0\b/ : /US\$\s?0\b/);
      expect(text).toContain(plans.pass.name);
      expect(text).toContain(plans.explorer.name);
      expect(text).toContain(plans.voyager.name);
      expect(text).toMatch(locale === 'en' ? /\$4\.99/ : /US\$\s?4,99/);
      expect(text).toMatch(locale === 'en' ? /\$9\.99/ : /US\$\s?9,99/);
      expect(text).not.toMatch(/placeholder|provisório/i);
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

  it.each(SUPPORTED_LOCALES)(
    'shows every amount in the currency it starts in: reais or US dollars, never both (%s)',
    (locale) => {
      const dollars = visibleText(render(locale, 'USD'));
      expect(dollars).not.toMatch(/R\$/);
      const reais = visibleText(render(locale, 'BRL'));
      expect(reais).toMatch(/R\$\s?49[,.]00/);
      expect(reais).toMatch(/R\$\s?14[,.]90/);
      expect(reais.replace(/R\$/g, '')).not.toMatch(/\$\s?\d/);
      // A currency without prices of its own sees the dollar ones.
      expect(visibleText(render(locale, 'EUR'))).not.toMatch(/R\$/);
    },
  );
});
