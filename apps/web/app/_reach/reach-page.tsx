import {
  addMonths,
  destinationImage,
  ESTIMATE_RESEARCHED_ON,
  formatMoney,
  HOME_CITIES,
  REACHES,
  SUGGEST_RATE_CURRENCIES,
  suggestReferenceRate,
  yearMonthOf,
  type Money,
  type ReachPlace,
} from '@globetrot/domain';
import { catalogs } from '@globetrot/i18n';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { siteOrigin } from '../../lib/site-url';
import { worldCountryPaths } from '../../lib/world-map';
import { creditValues, DestinationPhoto } from '../_imagery/destination-photo';
import { itineraryPath } from '../_itinerary/itinerary';
import { SITE_NAME } from '../site';
import { cityName, countryNames, monthName, reachAnswer, type ReachAnswer } from './answer';
import {
  plainAmount,
  REACH_DAYS,
  REACH_IMAGE_PATH,
  REACH_LOCALE,
  REACH_MONTHS_AHEAD,
  REACH_PARAMS,
  REACH_PATH,
  reachSearch,
  type ReachLanguage,
  type ReachQuery,
} from './query';
import { ReachMap } from './reach-map';
import { ReachShare } from './reach-share';
import styles from './reach.module.css';

const wholeIn = (language: ReachLanguage) => (amount: Money) =>
  formatMoney(amount, REACH_LOCALE[language], { precision: 'whole' });

/** The one sentence the page, its link preview and its shared text all say. */
export async function reachHeadline(query: ReachQuery, answer: ReachAnswer): Promise<string> {
  const t = await getTranslations({ locale: REACH_LOCALE[query.language], namespace: 'reach' });
  const values = {
    amount: wholeIn(query.language)(query.monthly),
    month: monthName(query.by, query.language),
  };
  if (answer.countriesInTime > 0) {
    return t('headline', { ...values, count: answer.countriesInTime });
  }
  const atHome = answer.byCountry.get(query.from.countryCode)?.reach === 'in-time';
  return t(atHome ? 'headlineHome' : 'headlineNone', values);
}

export async function reachMetadata(query: ReachQuery): Promise<Metadata> {
  const { language } = query;
  const t = await getTranslations({ locale: REACH_LOCALE[language], namespace: 'reach' });
  const origin = await siteOrigin();
  const at = (path: string) => new URL(path, origin).toString();
  // The page itself has one title for search engines; a link with answers in it says them.
  const title = query.asked ? await reachHeadline(query, reachAnswer(query)) : t('metaTitle');
  const description = t('metaDescription');
  const search = query.asked ? `?${reachSearch(query)}` : '';
  const image = {
    url: at(`${REACH_IMAGE_PATH[language]}${search}`),
    width: 1200,
    height: 630,
    alt: title,
  };
  return {
    title: `${t('metaTitle')} · ${SITE_NAME}`,
    description,
    alternates: {
      canonical: at(REACH_PATH[language]),
      languages: { en: at(REACH_PATH.en), 'pt-BR': at(REACH_PATH.pt) },
    },
    openGraph: { title, description, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

/**
 * "Where can I go?" (ADR-0028): where someone leaves from, what they save and when they would like to go, answered on
 * the world map and in lists. A plain form, so it works before any script and every answer has an address to share.
 */
export async function ReachPage({ query }: { query: ReachQuery }) {
  const { language } = query;
  const locale = REACH_LOCALE[language];
  const pt = language === 'pt';
  const t = await getTranslations({ locale, namespace: 'reach' });
  const imagery = await getTranslations({ locale, namespace: 'imagery' });
  const answer = reachAnswer(query);
  const headline = await reachHeadline(query, answer);
  const whole = wholeIn(language);
  const names = REACH_PARAMS[language];
  const countryName = countryNames(language);
  const currency = query.monthly.currency;
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, locale);

  const nameOf = (place: ReachPlace) =>
    place.destination
      ? pt
        ? place.destination.namePt
        : place.destination.name
      : countryName(place.id);
  const whenOf = (place: ReachPlace, length: 'long' | 'short') =>
    place.monthsNeeded === 0
      ? t('ready')
      : place.readyMonth
        ? t('from', { month: monthName(place.readyMonth, language, length) })
        : t('never');
  const costOf = (place: ReachPlace) => t('cost', { amount: whole(place.estimate.middle) });
  const plannerHref = (place: ReachPlace) =>
    `/?${new URLSearchParams({
      plano: place.id,
      de: query.from.id,
      dias: String(query.days),
      guardo: plainAmount(query.monthly),
      moeda: currency,
    })}#planner`;

  const countries = [...answer.byCountry]
    .map(([code, place]) => ({
      code,
      name: countryName(code),
      reach: place.reach,
      answer: [
        // A country of a suggested trip says which one it is.
        place.destination && nameOf(place) !== countryName(code)
          ? `${countryName(code)} (${nameOf(place)})`
          : countryName(code),
        costOf(place),
        whenOf(place, 'long'),
      ].join(' · '),
    }))
    .sort(byName);

  const cities = HOME_CITIES.map((city) => ({ ...city, name: pt ? city.pt : city.en })).sort(
    (a, b) =>
      Number((b.countryCode === 'BR') === pt) - Number((a.countryCode === 'BR') === pt) ||
      byName(a, b),
  );
  const months = Array.from({ length: REACH_MONTHS_AHEAD }, (_, index) =>
    addMonths(yearMonthOf(query.today), index + 1),
  );
  const lengths = [...new Set([...REACH_DAYS, query.days])].sort((a, b) => a - b);
  const search = reachSearch(query);
  const researched = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${ESTIMATE_RESEARCHED_ON}T12:00:00Z`),
  );
  const rate = suggestReferenceRate(currency);

  return (
    <main className={styles.page} lang={locale}>
      <nav className={styles.top} aria-label={SITE_NAME}>
        <Link href="/" className={styles.logo}>
          {SITE_NAME}
        </Link>
        <Link href="/#planner">{t('plan')}</Link>
      </nav>

      <header className={styles.hero}>
        <h1>{t('title')}</h1>
        <p>{t('lead')}</p>
      </header>

      <form className={styles.form} action={`${REACH_PATH[language]}#map`} method="get">
        <label>
          {t('form.from')}
          <select name={names.from} defaultValue={query.from.id}>
            {cities.map((city) => (
              <option key={city.id} value={city.id}>
                {city.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('form.monthly')}
          <input
            name={names.monthly}
            inputMode="numeric"
            autoComplete="off"
            required
            maxLength={12}
            defaultValue={plainAmount(query.monthly)}
          />
        </label>
        <label>
          {t('form.saved')}
          <input
            name={names.saved}
            inputMode="numeric"
            autoComplete="off"
            maxLength={12}
            defaultValue={plainAmount(query.saved)}
          />
        </label>
        <label>
          {t('form.currency')}
          <select name={names.currency} defaultValue={currency}>
            {SUGGEST_RATE_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('form.days')}
          <select name={names.days} defaultValue={query.days}>
            {lengths.map((days) => (
              <option key={days} value={days}>
                {t('form.dayCount', { count: days })}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('form.by')}
          <select name={names.by} defaultValue={query.by}>
            {months.map((month) => (
              <option key={month} value={month}>
                {monthName(month, language)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">{t('form.submit')}</button>
      </form>

      <section id="map" className={styles.answer} aria-labelledby="answer-title">
        {query.asked ? null : <p className={styles.example}>{t('example')}</p>}
        <h2 id="answer-title">{headline}</h2>
        <p className={styles.basis}>
          {t('basis', { city: cityName(query), days: query.days })}
          {query.saved.amountMinor > 0n
            ? ` ${t('basisSaved', { amount: whole(query.saved) })}`
            : ''}
        </p>
        <NextIntlClientProvider locale={locale} messages={{ reach: catalogs[locale].reach }}>
          <ReachMap label={headline} countries={countries} outlines={worldCountryPaths()} />
          <ReachShare
            text={headline}
            path={`${REACH_PATH[language]}?${search}`}
            storyPath={`${REACH_IMAGE_PATH[language]}?${search}&story=1`}
            asked={query.asked}
          />
        </NextIntlClientProvider>
      </section>

      {REACHES.map((reach) => {
        const places = answer.places.filter((place) => place.reach === reach);
        if (places.length === 0) return null;
        const cards = reach === 'in-time' ? places.filter((place) => place.destination) : [];
        const rows = places.filter((place) => !cards.includes(place));
        const list = (
          <ul className={styles.rows}>
            {rows.map((place) => (
              <li key={place.id}>
                {place.destination ? (
                  <Link href={itineraryPath(place.destination, language)}>{nameOf(place)}</Link>
                ) : (
                  <strong>{nameOf(place)}</strong>
                )}
                <span>{costOf(place)}</span>
                <span>{whenOf(place, 'short')}</span>
              </li>
            ))}
          </ul>
        );
        return (
          <section key={reach} className={styles.group} aria-labelledby={`${reach}-title`}>
            <h2 id={`${reach}-title`}>
              {t(`groups.${reach}`, { month: monthName(query.by, language) })}
            </h2>
            {cards.length > 0 ? (
              <ul className={styles.cards}>
                {cards.map((place) => {
                  const image = destinationImage('destination', place.id);
                  return (
                    <li key={place.id}>
                      {image ? (
                        <DestinationPhoto
                          image={image}
                          alt={imagery(`alt.${image.id}` as 'alt.destination-japan')}
                          sizes="(min-width: 960px) 300px, (min-width: 620px) 45vw, calc(100vw - 32px)"
                        />
                      ) : null}
                      <div>
                        <h3>{nameOf(place)}</h3>
                        <p>
                          <strong>{costOf(place)}</strong>
                          <br />
                          {whenOf(place, 'long')}
                        </p>
                        <Link href={plannerHref(place)} prefetch={false}>
                          {t('planThis')}
                          <span className={styles.srOnly}>: {nameOf(place)}</span>
                        </Link>
                        {image ? (
                          <small>{imagery.rich('credit', creditValues(image))}</small>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {rows.length === 0 ? null : reach === 'in-time' ? (
              list
            ) : (
              <details>
                <summary>{t('seeAll', { count: rows.length })}</summary>
                {list}
              </details>
            )}
          </section>
        );
      })}

      <section className={styles.group} aria-labelledby="next-title">
        <h2 id="next-title">{t('nextTitle')}</h2>
        <p>{t('nextBody')}</p>
        <Link className={styles.cta} href="/signup?next=%2Fonboarding" prefetch={false}>
          {t('nextCta')}
        </Link>
      </section>

      <section className={styles.group} aria-labelledby="how-title">
        <h2 id="how-title">{t('howTitle')}</h2>
        <p>{t('howCost', { date: researched })}</p>
        <p>{t('howCountries')}</p>
        <p>{t('howEntry')}</p>
        {rate ? (
          <p>
            {t('howRate', {
              date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
                rate.asOf,
              ),
            })}
          </p>
        ) : null}
        <Link href={REACH_PATH[pt ? 'en' : 'pt']} hrefLang={pt ? 'en' : 'pt-BR'}>
          <span lang={pt ? 'en' : 'pt-BR'}>{t('otherLanguage')}</span>
        </Link>
      </section>
    </main>
  );
}
