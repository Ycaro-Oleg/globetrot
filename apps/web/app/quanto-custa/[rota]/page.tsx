import {
  destinationImage,
  ESTIMATE_RESEARCHED_ON,
  estimatePlan,
  formatMoney,
  money,
  SUGGEST_MAX_DAYS,
  SUGGEST_MIN_DAYS,
  suggestPlan,
  toCurrencyCode,
  usualDays,
  type Money,
  type SuggestComfort,
} from '@globetrot/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { flightSearchUrl } from '../../../lib/flight-search';
import { siteOrigin } from '../../../lib/site-url';
import { creditValues, DestinationPhoto } from '../../_imagery/destination-photo';
import { itineraryPath } from '../../_itinerary/itinerary';
import styles from '../../_itinerary/itinerary.module.css';
import {
  COST_ROUTES,
  costRoute,
  costRoutePath,
  fromName,
  toName,
  type CostRoute,
} from '../../_route-cost/routes';
import { SITE_NAME } from '../../site';

type Props = { params: Promise<{ rota: string }> };

const LOCALE = 'pt-BR';
const BRL = toCurrencyCode('BRL');
const whole = (amount: Money) => formatMoney(amount, LOCALE, { precision: 'whole' });

const costOf = (route: CostRoute, days: number, comfort: SuggestComfort) =>
  estimatePlan(
    suggestPlan({ destination: route.to.id, likes: [], days, comfort })!,
    route.from,
    BRL,
  )!;

export function generateStaticParams() {
  return COST_ROUTES.map((route) => ({ rota: route.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const route = costRoute((await params).rota);
  if (!route) return {};
  const t = await getTranslations({ locale: LOCALE, namespace: 'routeCost' });
  const days = usualDays(route.to);
  const names = { from: fromName(route), to: toName(route) };
  const title = t('title', names);
  const description = t('metaDescription', {
    ...names,
    days,
    amount: whole(costOf(route, days, 'budget').middle),
  });
  return {
    title: `${title} · ${SITE_NAME}`,
    description,
    alternates: { canonical: new URL(costRoutePath(route), await siteOrigin()).toString() },
    openGraph: { title, description, type: 'article', locale: 'pt_BR' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/**
 * "Quanto custa viajar de X para Y" (ADR-0028): the whole trip's typical cost from one city, line by line, how it
 * changes with the days and the comfort, and what to save. The same estimate as the calculator's, in reais.
 */
export default async function RouteCostPage({ params }: Props) {
  const route = costRoute((await params).rota);
  if (!route) notFound();
  const t = await getTranslations({ locale: LOCALE, namespace: 'routeCost' });
  const lines = await getTranslations({ locale: LOCALE, namespace: 'onboarding.costs.lines' });
  const why = await getTranslations({ locale: LOCALE, namespace: 'suggest.why' });
  const imagery = await getTranslations({ locale: LOCALE, namespace: 'imagery' });
  const names = { from: fromName(route), to: toName(route) };
  const days = usualDays(route.to);
  const cost = costOf(route, days, 'budget');
  const travel = cost.lines[0]!;
  const image = destinationImage('destination', route.to.id);
  const researched = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${ESTIMATE_RESEARCHED_ON}T12:00:00Z`),
  );
  const lengths = [...new Set([days - 2, days, days + 3])].filter(
    (length) => length >= SUGGEST_MIN_DAYS && length <= SUGGEST_MAX_DAYS,
  );
  const sights = suggestPlan({
    destination: route.to.id,
    likes: [],
    days,
    comfort: 'budget',
  })!.stops.flatMap((stop) => stop.experiences);
  const others = COST_ROUTES.filter(
    (other) => other !== route && (other.from === route.from || other.to === route.to),
  );
  const monthly = (months: bigint) => whole(money(cost.middle.amountMinor / months, BRL));
  // A date far enough ahead for fares to be open, only to open the search with something in it.
  const start = new Date(Date.now() + 120 * 86_400_000);
  const day = (offset: number) =>
    new Date(start.getTime() + offset * 86_400_000).toISOString().slice(0, 10);

  return (
    <main className={styles.page} lang={LOCALE}>
      <nav className={styles.top} aria-label={SITE_NAME}>
        <Link href="/" className={styles.logo}>
          {SITE_NAME}
        </Link>
        <Link href={itineraryPath(route.to, 'pt')}>{t('itinerary')}</Link>
      </nav>

      <header className={styles.hero}>
        <p className={styles.kicker}>{t('kicker')}</p>
        <h1>{t('title', names)}</h1>
        <p className={styles.lead}>
          {t('lead', {
            days,
            amount: whole(cost.middle),
            low: whole(cost.low),
            high: whole(cost.high),
          })}
        </p>
        <Link
          className={styles.cta}
          href={`/?plano=${route.to.id}&de=${route.from.id}#planner`}
          prefetch={false}
        >
          {t('cta')}
        </Link>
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

      <section className={styles.costs} aria-labelledby="lines-title">
        <h2 id="lines-title">{t('linesTitle', { days })}</h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('part')}</th>
              <th scope="col">{t('typical')}</th>
              <th scope="col">{t('range')}</th>
            </tr>
          </thead>
          <tbody>
            {cost.lines.map((line) => (
              <tr key={line.kind}>
                <th scope="row">{lines(line.kind)}</th>
                <td>{whole(line.middle)}</td>
                <td>{t('lineRange', { low: whole(line.low), high: whole(line.high) })}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">{t('total')}</th>
              <td>{whole(cost.middle)}</td>
              <td>{t('lineRange', { low: whole(cost.low), high: whole(cost.high) })}</td>
            </tr>
          </tbody>
        </table>
        {travel.kind === 'flight' ? (
          <p>
            <a
              href={flightSearchUrl({
                from: route.from.pt,
                to: route.to.stops[0]!.namePt,
                start: day(0),
                end: day(days - 1),
                currency: 'BRL',
                locale: LOCALE,
              })}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('checkFlight')} <span aria-hidden="true">↗</span>
            </a>
          </p>
        ) : null}
        <p className={styles.note}>{t('note', { date: researched })}</p>
      </section>

      <section className={styles.costs} aria-labelledby="lengths-title">
        <h2 id="lengths-title">{t('lengthsTitle')}</h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('lengthColumn')}</th>
              <th scope="col">{t('budget')}</th>
              <th scope="col">{t('comfort')}</th>
            </tr>
          </thead>
          <tbody>
            {lengths.map((length) => (
              <tr key={length}>
                <th scope="row">{t('days', { count: length })}</th>
                <td>{whole(costOf(route, length, 'budget').middle)}</td>
                <td>{whole(costOf(route, length, 'comfort').middle)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={styles.note}>{t('lengthsNote')}</p>
      </section>

      <section className={styles.costs} aria-labelledby="save-title">
        <h2 id="save-title">{t('saveTitle')}</h2>
        <p>{t('save', { days, six: monthly(6n), nine: monthly(9n), twelve: monthly(12n) })}</p>
        <Link
          className={styles.cta}
          href={`/?plano=${route.to.id}&de=${route.from.id}#planner`}
          prefetch={false}
        >
          {t('ctaMonth')}
        </Link>
      </section>

      <section className={styles.more} aria-labelledby="sights-title">
        <h2 id="sights-title">{t('sightsTitle', names)}</h2>
        <ul>
          {sights.slice(0, 6).map((sight) => (
            <li key={sight.id}>
              <strong>{sight.namePt}</strong>
              <br />
              <span className={styles.why}>{why(sight.id as 'tokyo-sensoji-dawn')}</span>
            </li>
          ))}
        </ul>
        <Link href={itineraryPath(route.to, 'pt')}>{t('sightsMore')}</Link>
      </section>

      <section className={styles.more} aria-labelledby="others-title">
        <h2 id="others-title">{t('othersTitle')}</h2>
        <ul>
          {others.map((other) => (
            <li key={other.slug}>
              <Link href={costRoutePath(other)}>
                {t('title', { from: fromName(other), to: toName(other) })}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
