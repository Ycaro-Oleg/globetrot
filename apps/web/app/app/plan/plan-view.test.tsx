import { catalogs, SUPPORTED_LOCALES, type SupportedLocale } from '@globetrot/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { BillingView } from '../../../lib/billing';

vi.mock('./actions', () => ({ startCheckout: vi.fn(), openPortal: vi.fn() }));
const navigation = vi.hoisted(() => ({ pathname: '/app/trips' }));
vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }));

import { PlanBanner } from '../_components/plan-banner';
import { PlanView } from './plan-view';

const trial: BillingView = {
  access: 'trial',
  overLimit: false,
  priceCurrency: 'USD',
  passCredits: 0,
  passes: [],
  trialEndsAt: '2026-11-08T12:00:00.000Z',
  trialDaysLeft: 5,
  plan: null,
  interval: null,
  status: null,
  renewsAt: null,
  endsAt: null,
  provider: null,
  maxActiveTrips: 10,
  activeTrips: 2,
  countedTrips: 2,
  credits: {
    monthly: 15,
    monthlyLeft: 12,
    topUpLeft: 0,
    total: 12,
    periodEnd: '2026-11-08T12:00:00.000Z',
    dailyCap: 40,
  },
};
const expired: BillingView = {
  ...trial,
  access: 'free',
  overLimit: true,
  maxActiveTrips: 1,
  trialDaysLeft: 0,
  credits: { ...trial.credits, monthly: 5, monthlyLeft: 5, total: 5 },
};
const free: BillingView = { ...expired, overLimit: false, activeTrips: 2, countedTrips: 1 };
const voyager: BillingView = {
  ...trial,
  access: 'voyager',
  plan: 'voyager',
  interval: 'month',
  status: 'active',
  renewsAt: '2026-12-05T00:00:00.000Z',
  maxActiveTrips: null,
  credits: { ...trial.credits, monthly: 400, monthlyLeft: 390, total: 390 },
};

const wrap = (locale: SupportedLocale, node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

describe.each(SUPPORTED_LOCALES)('plan page (%s)', (locale) => {
  const copy = catalogs[locale].planPage;
  const plans = catalogs[locale].plans;

  it('shows the trial, the credits meter, the pass and Explorer, without Voyager', () => {
    const html = wrap(locale, <PlanView billing={trial} />);
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuenow="12"');
    expect(text(html)).toContain(plans.explorer.name);
    expect(text(html)).not.toContain(plans.voyager.name);
    expect(html).toContain('href="/app/pass"');
    expect(html.match(/class="[^"]*cta[^"]*"/g)).toHaveLength(1);
    // The year comes picked: its price per month, and the whole payment under it.
    expect(html).toMatch(locale === 'en' ? /\$3\.33/ : /US\$\s?3,33/);
    expect(html).toMatch(locale === 'en' ? /\$39\.99/ : /US\$\s?39,99/);
    expect(html).not.toMatch(/planPage\.|plans\./);
  });

  it('sells no second plan while a store charges for one, and says where to change it', () => {
    const html = wrap(
      locale,
      <PlanView
        billing={{ ...voyager, access: 'explorer', plan: 'explorer', provider: 'play_store' }}
      />,
    );
    const seen = text(html);
    const managed = copy.managedByStore.replace('{store}', 'Google Play');
    // Under the plan, and in place of the button on every other offer.
    expect(seen.split(managed).length).toBeGreaterThan(2);
    for (const plan of ['explorer', 'voyager'] as const) {
      expect(seen).not.toContain(copy.choose.replace('{plan}', plans[plan].name));
    }
  });

  it('says a canceled year ends with the year, not with its month of credits', () => {
    const html = wrap(
      locale,
      <PlanView
        billing={{
          ...voyager,
          interval: 'year',
          status: 'canceled',
          renewsAt: null,
          endsAt: '2027-11-05T00:00:00.000Z',
        }}
      />,
    );
    expect(text(html)).toContain(
      copy.ends.replace('{date}', locale === 'en' ? 'November 5' : '5 de novembro'),
    );
  });

  it('offers nothing to buy in waitlist mode, and says nothing is charged yet', () => {
    const html = wrap(locale, <PlanView billing={trial} paymentsOpen={false} />);
    expect(text(html)).toContain(copy.checkoutSoon);
    expect(text(html)).not.toContain(copy.choose.replace(/\{plan\}.*/, '').trim());
    expect(html).not.toMatch(/<button[^>]*>[^<]*(\$|R\$)/);
  });

  it('keeps the plan and the period picked on the landing', () => {
    const html = wrap(
      locale,
      <PlanView billing={trial} picked={{ plan: 'voyager', interval: 'month' }} />,
    );
    expect(html).toMatch(locale === 'en' ? /\$9\.99/ : /US\$\s?9,99/);
    const highlighted = html.slice(html.indexOf('data-highlighted'));
    expect(highlighted).toContain(`<h3>${plans.voyager.name}</h3>`);
    expect(highlighted).not.toContain(`<h3>${plans.explorer.name}</h3>`);
  });

  it('says when more trips are active than the free plan keeps, and that nothing is lost', () => {
    const html = wrap(locale, <PlanView billing={expired} />);
    expect(text(html)).toContain(copy.expiredTitle);
    expect(text(html)).toContain(copy.expiredBody);
    expect(html).toContain('href="/app/trips"');
    expect(html.match(/class="[^"]*cta[^"]*"/g)).toHaveLength(1);
  });

  it('describes the free plan: monthly credits, the counted trip and the trip pass', () => {
    const shown = text(wrap(locale, <PlanView billing={free} />));
    expect(shown).toContain(copy.freeTitle);
    expect(shown).toContain(copy.passTitle);
    expect(shown).toMatch(locale === 'en' ? /\$9\.99/ : /US\$\s?9,99/);
    // One of the two active trips has a pass, so it is not counted.
    expect(shown).toMatch(locale === 'en' ? /1 trip with a pass/ : /1 viagem com passe/);
  });

  it('shows prices in reais when the API says so', () => {
    const html = wrap(locale, <PlanView billing={{ ...free, priceCurrency: 'BRL' }} />);
    expect(html).toMatch(/R\$\s?119[,.]00/);
    expect(html).toMatch(/R\$\s?49[,.]00/);
    // The small credit pack sits beside the large one.
    expect(html).toMatch(/R\$\s?4[,.]90/);
  });

  it('says why a change was not saved when the person was sent here over the limit', () => {
    const html = wrap(locale, <PlanView billing={expired} planRequired />);
    expect(text(html)).toContain(copy.planRequiredBody);
    expect(text(html)).not.toContain(copy.expiredBody);
  });

  it('marks the current plan and offers to manage the payment', () => {
    const shown = text(wrap(locale, <PlanView billing={voyager} />));
    expect(shown).toContain(copy.current);
    expect(shown).toContain(copy.manage);
  });

  it('says when the plan cannot be read', () => {
    expect(wrap(locale, <PlanView billing={null} />)).toContain('role="alert"');
  });
});

describe.each(SUPPORTED_LOCALES)('free-week line (%s)', (locale) => {
  const copy = catalogs[locale].shell.plan;

  it('counts the days left in the trial, says when trips are over the limit, and is quiet otherwise', () => {
    expect(wrap(locale, <PlanBanner billing={trial} />)).toContain('href="/app/plan"');
    expect(text(wrap(locale, <PlanBanner billing={expired} />))).toContain(copy.expiredCta);
    expect(wrap(locale, <PlanBanner billing={voyager} />)).toBe('');
    expect(wrap(locale, <PlanBanner billing={free} />)).toBe('');
    expect(wrap(locale, <PlanBanner billing={null} />)).toBe('');
  });

  it('stays out of the plan page, which says the same thing in full', () => {
    navigation.pathname = '/app/plan';
    try {
      expect(wrap(locale, <PlanBanner billing={expired} />)).toBe('');
    } finally {
      navigation.pathname = '/app/trips';
    }
  });
});

describe.each(SUPPORTED_LOCALES)('back from checkout (%s)', (locale) => {
  it('thanks the person while Stripe confirms the payment', () => {
    const copy = catalogs[locale].planPage;
    expect(wrap(locale, <PlanView billing={trial} paid="plan" />)).toContain(
      copy.thanksPlan.slice(0, 12),
    );
    expect(wrap(locale, <PlanView billing={trial} paid="top-up" />)).toContain(
      copy.thanksTopUp.slice(0, 12),
    );
  });
});
