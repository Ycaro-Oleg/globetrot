import {
  convert,
  destinationImage,
  estimatePlan,
  formatMoney,
  money,
  SUGGEST_RATE_CURRENCIES,
  suggestedDestinationsIn,
  suggestPlan,
  suggestReferenceRate,
  toCurrencyCode,
  usualDays,
  type Money,
  type SuggestedDestination,
} from '@globetrot/domain';
import { startingCurrency } from '@globetrot/i18n';
import { catalogs } from '@globetrot/i18n';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { isInterestListEnabled } from '../../lib/flags';
import { siteOrigin } from '../../lib/site-url';
import { creditValues, DestinationPhoto } from '../_imagery/destination-photo';
import { InterestListForm } from '../_interest-list/interest-list-form';
import { COST_ROUTES, costRoutePath, fromName, toName } from '../_route-cost/routes';
import { SITE_NAME } from '../site';
import styles from './itinerary.module.css';

export type ItineraryLanguage = 'en' | 'pt';
const LOCALE = { en: 'en', pt: 'pt-BR' } as const;
const BASE = { en: '/itineraries', pt: '/roteiros' } as const;
const STARTING_CURRENCY = {
  en: startingCurrency({ locale: LOCALE.en }),
  pt: startingCurrency({ locale: LOCALE.pt }),
} as const;
const CURRENCY_PARAM = { en: 'currency', pt: 'moeda' } as const;

export const itineraryPath = (destination: SuggestedDestination, language: ItineraryLanguage) =>
  `${BASE[language]}/${language === 'pt' ? destination.slugPt : destination.slug}`;

/** The reference plan: every stop at its usual nights, everything the person might like. */
export function referencePlan(destination: SuggestedDestination, comfort: 'budget' | 'comfort') {
  return suggestPlan({
    destination: destination.id,
    likes: [],
    days: usualDays(destination),
    comfort,
  })!;
}

/**
 * The currency the visitor picked from the page's switch. Until they pick, the address decides, so the page reads the
 * same for everyone and for search engines: reais in Portuguese, US dollars in English (ADR-0043).
 */
export function pickedCurrency(value: string | undefined, language: ItineraryLanguage): string {
  return value && (SUGGEST_RATE_CURRENCIES as readonly string[]).includes(value)
    ? value
    : STARTING_CURRENCY[language];
}

export async function itineraryMetadata(
  destination: SuggestedDestination,
  language: ItineraryLanguage,
): Promise<Metadata> {
  const t = await getTranslations({ locale: LOCALE[language], namespace: 'itinerary' });
  const plan = referencePlan(destination, 'budget');
  const name = language === 'pt' ? destination.namePt : destination.name;
  const title = t('metaTitle', { destination: name, days: plan.days });
  const description = t('metaDescription', {
    destination: name,
    stops: plan.stops.length,
    days: plan.days,
  });
  const origin = await siteOrigin();
  return {
    title: `${title} · ${SITE_NAME}`,
    description,
    alternates: {
      canonical: new URL(itineraryPath(destination, language), origin).toString(),
      languages: {
        en: new URL(itineraryPath(destination, 'en'), origin).toString(),
        'pt-BR': new URL(itineraryPath(destination, 'pt'), origin).toString(),
      },
    },
    openGraph: { title, description, type: 'article' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/**
 * A public, indexable itinerary built from the curated catalog (ADR-0028): the route with nights, the experiences
 * and why they are worth it, the typical cost per person with its research date, what to set aside each month, and
 * the way to make it one's own. Every amount is a typical range, never a quote.
 */
export async function Itinerary({
  destination,
  language,
  currency,
}: {
  destination: SuggestedDestination;
  language: ItineraryLanguage;
  currency: string;
}) {
  const locale = LOCALE[language];
  const t = await getTranslations({ locale, namespace: 'itinerary' });
  const why = await getTranslations({ locale, namespace: 'suggest.why' });
  const routeCost = await getTranslations({ locale, namespace: 'routeCost' });
  const costRoutes = COST_ROUTES.filter((route) => route.to === destination);
  const pt = language === 'pt';
  const plan = referencePlan(destination, 'budget');
  const comfort = referencePlan(destination, 'comfort');
  const rate = currency === 'USD' ? null : suggestReferenceRate(toCurrencyCode(currency));
  const inCurrency = (usd: Money) => (rate ? convert(usd, rate).converted : usd);
  const fmt = (usd: Money) => formatMoney(inCurrency(usd), locale, { precision: 'whole' });
  const usd = (whole: number) => money(BigInt(whole) * 100n, 'USD');
  const range = (low: number, high: number) =>
    low === high ? fmt(usd(low)) : `${fmt(usd(low))}–${fmt(usd(high))}`;
  const whole = (amount: Money) => formatMoney(amount, locale, { precision: 'whole' });
  const costOf = (reference: typeof plan) =>
    estimatePlan(reference, null, toCurrencyCode(currency)) ?? reference.estimate;
  const total = costOf(plan);
  const comfortTotal = costOf(comfort);
  const monthly = (months: number) =>
    whole(money(total.middle.amountMinor / BigInt(months), total.middle.currency));
  const name = pt ? destination.namePt : destination.name;
  const researched = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${plan.researchedOn}T12:00:00Z`),
  );
  const others = suggestedDestinationsIn(language).filter((other) => other.id !== destination.id);
  const image = destinationImage('destination', destination.id);
  const imagery = await getTranslations({ locale, namespace: 'imagery' });

  return (
    <main className={styles.page} lang={locale}>
      <nav className={styles.top} aria-label={t('navLabel')}>
        <Link href="/" className={styles.logo}>
          {SITE_NAME}
        </Link>
        <Link href={itineraryPath(destination, pt ? 'en' : 'pt')} hrefLang={pt ? 'en' : 'pt-BR'}>
          {t('otherLanguage')}
        </Link>
      </nav>

      <header className={styles.hero}>
        <p className={styles.kicker}>{t('kicker')}</p>
        <h1>{t('title', { destination: name, days: plan.days })}</h1>
        <p className={styles.lead}>
          {t('lead', { stops: plan.stops.length, nights: plan.nights })}
        </p>
        <div className={styles.currencies} role="group" aria-label={t('currencyLabel')}>
          {(pt ? ['BRL', 'USD', 'EUR'] : ['USD', 'BRL', 'EUR']).map((code) => (
            <Link
              key={code}
              href={
                code === STARTING_CURRENCY[language]
                  ? itineraryPath(destination, language)
                  : `?${CURRENCY_PARAM[language]}=${code}`
              }
              aria-current={code === currency ? 'true' : undefined}
              scroll={false}
            >
              {code}
            </Link>
          ))}
        </div>
      </header>

      {image ? (
        <figure className={styles.photo}>
          <DestinationPhoto
            image={image}
            alt={imagery(`alt.${image.id}` as 'alt.destination-japan')}
            sizes="(min-width: 760px) 728px, calc(100vw - 32px)"
            priority
          />
          <figcaption>{imagery.rich('credit', creditValues(image))}</figcaption>
        </figure>
      ) : null}

      <section className={styles.costs} aria-labelledby="cost-title">
        <h2 id="cost-title">{t('costTitle')}</h2>
        <dl>
          <div>
            <dt>{t('budget')}</dt>
            <dd>
              {whole(total.low)}–{whole(total.high)}
            </dd>
          </div>
          <div>
            <dt>{t('comfort')}</dt>
            <dd>
              {whole(comfortTotal.low)}–{whole(comfortTotal.high)}
            </dd>
          </div>
        </dl>
        <p>{t('save', { six: monthly(6), twelve: monthly(12) })}</p>
        <p className={styles.note}>
          {t('costNote', { date: researched })}
          {rate ? ` ${t('rateNote', { currency })}` : ''}
        </p>
        <Link className={styles.cta} href={`/?plano=${destination.id}#planner`}>
          {t('cta')}
        </Link>
      </section>

      <ol className={styles.stops}>
        {plan.stops.map(({ stop, nights, experiences, next }) => (
          <li key={stop.key}>
            <h2>
              {pt ? stop.namePt : stop.name}
              <span>{t('nights', { count: nights })}</span>
            </h2>
            <ul>
              {experiences.map((experience) => (
                <li key={experience.id}>
                  <strong>{pt ? experience.namePt : experience.name}</strong>
                  {experience.offbeat ? (
                    <span className={styles.offbeat}>{t('offbeat')}</span>
                  ) : null}
                  <span className={styles.price}>
                    {experience.cost[1] === 0
                      ? t('free')
                      : range(experience.cost[0], experience.cost[1])}
                  </span>
                  <small className={styles.why}>{why(experience.id as 'tokyo-sensoji-dawn')}</small>
                </li>
              ))}
            </ul>
            {next ? (
              <p className={styles.leg}>
                {t(`leg.${next.mode}`)} · {range(next.cost[0], next.cost[1])}
              </p>
            ) : null}
          </li>
        ))}
      </ol>

      {/* The page speaks its own language, which can differ from the app's: the form gets that language's copy.
          Off until the owner switches the list on (`FEATURE_INTEREST_LIST`). */}
      {isInterestListEnabled() ? (
        <NextIntlClientProvider
          locale={locale}
          messages={{ interestList: catalogs[locale].interestList }}
        >
          <InterestListForm source="itinerary" locale={locale} />
        </NextIntlClientProvider>
      ) : null}

      {pt && costRoutes.length > 0 ? (
        <section className={styles.more} aria-labelledby="routes-title">
          <h2 id="routes-title">{routeCost('fromTitle')}</h2>
          <ul>
            {costRoutes.map((route) => (
              <li key={route.slug}>
                <Link href={costRoutePath(route)}>
                  {routeCost('title', { from: fromName(route), to: toName(route) })}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={styles.more} aria-labelledby="more-title">
        <h2 id="more-title">{t('moreTitle')}</h2>
        <ul>
          {others.map((other) => (
            <li key={other.id}>
              <Link href={itineraryPath(other, language)}>{pt ? other.namePt : other.name}</Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
