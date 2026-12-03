import {
  destinationPlaces,
  destinationImage,
  estimatePlan,
  formatMoney,
  homeCity,
  FREE_TERMS,
  money,
  PLAN_PRICES,
  POPULAR_PLACES,
  suggestedDestination,
  suggestPlan,
  sum,
  toCurrencyCode,
  toLocalDate,
  TRIAL_TERMS,
  TRIP_PASS,
  usualDays,
  type Money,
} from '@globetrot/domain';
import { startingCurrency } from '@globetrot/i18n';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { isInterestListEnabled } from '../lib/flags';
import { setScaffoldLocale } from './actions';
import { livePlan } from './app/(trip)/budget/budget-plan';
import { DestinationPhoto } from './_imagery/destination-photo';
import { LandingLiveMap } from './landing-live-map';
import { LandingSuggest } from './landing-suggest';
import { HeroRoutes } from './landing-hero-routes';
import { LandingAnchors } from './landing-anchors';
import { LandingPhone } from './landing-phone';
import { LandingPip } from './landing-pip';
import { LandingReveal } from './landing-reveal';
import { LandingScroll, Words } from './landing-scroll';
import { PipDemo } from './landing-interactive';
import { Pricing } from './landing-pricing';
import { StickyCta } from './landing-sticky-cta';
import { ConsentLink } from './analytics';
import { InterestListForm } from './_interest-list/interest-list-form';
import { TrackedLink } from './tracked-link';
import { Logomark } from './logomark';
import { SITE_NAME } from './site';
import phone from './landing-phone.module.css';
import styles from './landing.module.css';

/** The three trips priced on the page: near first in Portuguese, far in English. */
const PRICED = {
  'pt-BR': ['sao-paulo', 'rio-de-la-plata', 'portugal'],
  en: ['portugal', 'japan', 'paris'],
} as const;

/** The flight over "how it works": from above step 1's card to step 2's to step 3's (centres at 1/6, 1/2, 5/6). */
const STEP_PINS = [
  [200, 128],
  [600, 128],
  [1000, 128],
] as const;
const STEP_ROUTE = 'M200 126 Q400 14 600 126 Q800 14 1000 126';

/** The scrolling band of destinations: two rows of twelve, spread around the world. */
const MARQUEE = [
  'Lisbon',
  'Tokyo',
  'Rio de Janeiro',
  'Paris',
  'Cape Town',
  'New York',
  'Bali',
  'Buenos Aires',
  'Rome',
  'Reykjavik',
  'Cusco',
  'Seoul',
  'Marrakech',
  'Sydney',
  'Jericoacoara',
  'Istanbul',
  'Mexico City',
  'Santorini',
  'Kyoto',
  'Ushuaia',
  'Barcelona',
  'Havana',
  'Dubai',
  'Fernando de Noronha',
];

/** The trip "how it works" walks through, worked out by the same estimate as a real one. */
const DEMO_TRIP = {
  BRL: { from: 'fortaleza', to: 'sao-paulo', days: 4, monthly: 600n },
  USD: { from: 'new-york', to: 'portugal', days: 8, monthly: 300n },
} as const;

/**
 * The public landing page (white palette, ADR-0035): a light hero over the blue halftone world, how it works in
 * three steps on a real estimate, Pip with a live approve / dismiss demo, three priced destinations, pricing and a FAQ.
 * Every amount follows the language (ADR-0043): reais in Portuguese, US dollars in English.
 */
export function Landing() {
  const t = useTranslations('landing');
  const auth = useTranslations('auth');
  const imagery = useTranslations('imagery');
  const lineNames = useTranslations('onboarding.costs.lines');
  const locale = useLocale();
  const pt = locale === 'pt-BR';
  // Destinations for the scrolling band, in the page's language (proper names, not copy).
  const placeName = (en: string) => {
    const place = POPULAR_PLACES.find((candidate) => candidate.en === en);
    return place ? (locale === 'pt-BR' ? place.pt : place.en) : en;
  };
  const heroLabels = {
    fortaleza: placeName('Fortaleza'),
    saoPaulo: placeName('São Paulo'),
    newYork: placeName('New York'),
    lisbon: placeName('Lisbon'),
    paris: placeName('Paris'),
    tokyo: placeName('Tokyo'),
  };
  const places = MARQUEE.flatMap((name) => {
    const place = POPULAR_PLACES.find((candidate) => candidate.en === name);
    return place ? [locale === 'pt-BR' ? place.pt : place.en] : [];
  });
  const prices = startingCurrency(locale);
  const priceCurrency = toCurrencyCode(prices);
  const whole = (amount: Money) => formatMoney(amount, locale, { precision: 'whole' });
  const demo = DEMO_TRIP[prices];
  const demoHome = homeCity(demo.from)!;
  const demoPlace = suggestedDestination(demo.to)!;
  const demoCost = estimatePlan(
    suggestPlan({ destination: demo.to, likes: [], days: demo.days, comfort: 'budget' })!,
    demoHome,
    priceCurrency,
  )!;
  const demoMonthly = money(demo.monthly * 100n, priceCurrency);
  const demoAnswer = livePlan({
    total: demoCost.middle,
    saved: money(0n, priceCurrency),
    monthly: demoMonthly,
    startDate: null,
    today: toLocalDate(new Date().toISOString().slice(0, 10)),
  });
  const monthYear = (iso: string, month: 'short' | 'long') =>
    new Intl.DateTimeFormat(locale, { month, year: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${iso.slice(0, 7)}-15T12:00:00Z`),
    );
  const priced = PRICED[pt ? 'pt-BR' : 'en'].map((id) => {
    const destination = suggestedDestination(id)!;
    const days = usualDays(destination);
    const plan = suggestPlan({ destination: id, likes: [], days, comfort: 'budget' })!;
    return {
      id,
      days,
      researchedOn: plan.researchedOn,
      name: pt ? destination.namePt : destination.name,
      places: destinationPlaces(destination, pt ? 'pt' : 'en').join(' · '),
      cost: estimatePlan(plan, null, priceCurrency)!.middle,
      href: pt ? `/roteiros/${destination.slugPt}` : `/itineraries/${destination.slug}`,
      image: destinationImage('destination', id)!,
    };
  });
  // One note covers the three trips: it gives the oldest research date.
  const pricedOn = priced.map((trip) => trip.researchedOn).sort()[0]!;
  const price = (minor: bigint) => formatMoney(money(minor, prices), locale, { precision: 'full' });
  // Prices and the trial length come from the domain, so the answer cannot drift from the pricing table.
  const faqValues = {
    days: TRIAL_TERMS.days,
    explorerMonthly: price(PLAN_PRICES.explorer[prices].monthlyMinor),
    explorerAnnual: price(PLAN_PRICES.explorer[prices].annualMinor),
    voyagerMonthly: price(PLAN_PRICES.voyager[prices].monthlyMinor),
    voyagerAnnual: price(PLAN_PRICES.voyager[prices].annualMinor),
    credits: FREE_TERMS.credits,
    pass: price(TRIP_PASS.prices[prices]),
  };
  const accent = (chunks: React.ReactNode) => <span className={styles.accent}>{chunks}</span>;

  const steps = [
    {
      n: '01',
      title: t('step1Title'),
      body: t('step1Body'),
      tone: 'light',
      demo: [
        ['A', t('demoFrom'), pt ? demoHome.pt : demoHome.en],
        ['B', t('demoTo'), pt ? demoPlace.namePt : demoPlace.name],
        ['↔', t('demoLength'), t('suggest.days', { count: demo.days })],
      ],
    },
    {
      n: '02',
      title: t('step2Title'),
      body: t('step2Body'),
      tone: 'dark',
      demo: [
        ...demoCost.lines
          .slice(0, 2)
          .map((line) => ['≈', lineNames(line.kind), whole(line.middle)] as const),
        [
          '+',
          t('demoRest'),
          whole(
            sum(
              demoCost.lines.slice(2).map((line) => line.middle),
              priceCurrency,
            ),
          ),
        ],
      ],
    },
    {
      n: '03',
      title: t('step3Title'),
      body: t('step3Body'),
      tone: 'blue',
      demo: [
        ['=', t('demoTotal'), whole(demoCost.middle)],
        ['+', t('demoMonthly'), whole(demoMonthly)],
        ['✓', t('demoReady'), monthYear(demoAnswer.readyMonth!, 'short')],
      ],
    },
  ] as const;

  return (
    <div className={styles.site} data-landing>
      <section className={styles.hero} id="top" aria-labelledby="hero-title">
        <header className={styles.nav}>
          <Link href="/" className={styles.brand}>
            <Logomark className={styles.brandRing} onDark />
            <span>{SITE_NAME}</span>
          </Link>
          <nav className={styles.navLinks} aria-label={t('navSections')}>
            <a href="#how">{t('navHow')}</a>
            <a href="#pip">{t('navPip')}</a>
            <a href="#trips">{t('navExamples')}</a>
            <a href="#pricing">{t('navPricing')}</a>
          </nav>
          <div className={styles.navActions}>
            <form action={setScaffoldLocale} aria-label={auth('language')} className={styles.lang}>
              <button type="submit" name="locale" value="en" aria-pressed={locale === 'en'}>
                EN
              </button>
              <button type="submit" name="locale" value="pt-BR" aria-pressed={locale === 'pt-BR'}>
                PT
              </button>
            </form>
            <Link href="/login" className={styles.login}>
              {t('navLogin')}
            </Link>
            <TrackedLink href="/signup" className={styles.navCta} event="cta_click">
              {t('navStart')}
            </TrackedLink>
          </div>
        </header>

        <div className={styles.heroCopy}>
          <span className={styles.heroKicker}>{t('kicker')}</span>
          <h1 id="hero-title">{t.rich('heroTitle', { accent })}</h1>
          <p>{t('heroLead')}</p>
          <div className={styles.heroActions}>
            <TrackedLink href="#planner" className={styles.cta} event="cta_click">
              {t('heroCta')} <span aria-hidden="true">→</span>
            </TrackedLink>
            <a href="#how" className={styles.heroGhost}>
              {t('heroCta2')}
            </a>
          </div>
        </div>

        <div className={styles.world} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- a decorative SVG, already the right size */}
          <img
            src="/world-halftone-sea.svg"
            alt=""
            width={1322}
            height={654}
            fetchPriority="high"
            decoding="async"
          />
          <HeroRoutes labels={heroLabels} />
        </div>
        {/* Keyed by language: switching it starts the questions again, in that language's currency. */}
        <LandingSuggest key={locale} currency={prices} signupHref="/signup?next=%2Fapp%2Fstart" />
      </section>

      <main>
        <section className={styles.section} id="see" aria-labelledby="see-title">
          <div className={styles.heading} data-reveal>
            <span className={styles.kicker}>{t('seeKicker')}</span>
            <h2 id="see-title" data-words>
              <Words text={t('seeTitle')} />
            </h2>
            <p className={styles.seeBody}>{t('seeBody')}</p>
          </div>
          <LandingLiveMap />
        </section>

        <section className={styles.section} id="how" aria-labelledby="how-title" data-step-path>
          <div className={styles.heading} data-reveal>
            <span className={styles.kicker}>{t('howKicker')}</span>
            <h2 id="how-title">{t('howTitle')}</h2>
          </div>
          <div className={styles.stepsWrap}>
            <svg className={styles.stepPath} viewBox="0 0 1200 150" aria-hidden="true">
              <defs>
                <mask id="step-route-mask" maskUnits="userSpaceOnUse">
                  <path
                    d={STEP_ROUTE}
                    pathLength={1}
                    className={styles.stepRouteDraw}
                    data-route-draw
                  />
                </mask>
              </defs>
              <path d={STEP_ROUTE} className={styles.stepRouteTrack} />
              <path
                d={STEP_ROUTE}
                className={styles.stepRoute}
                mask="url(#step-route-mask)"
                data-route
              />
              {STEP_PINS.map(([x, y], index) => (
                <g key={x} data-pin data-tip={`${x} ${y}`} className={styles.stepPin}>
                  <path
                    d={`M${x} ${y} c-4-7 -14-14 -14-24 a14 14 0 1 1 28 0 c0 10 -10 17 -14 24z`}
                  />
                  <text x={x} y={y - 19}>
                    {index + 1}
                  </text>
                </g>
              ))}
              <g data-plane className={styles.stepPlane} transform="translate(-60 -60)">
                <path d="M15 0 L-6 -3.4 L-11 -13 L-15 -13 L-11 -2.6 L-17 -1.8 L-20 -6.5 L-23 -6.5 L-21 0 L-23 6.5 L-20 6.5 L-17 1.8 L-11 2.6 L-15 13 L-11 13 L-6 3.4 Z" />
              </g>
            </svg>
            <ol className={styles.steps}>
              {steps.map((step) => (
                <li key={step.n} className={styles.step} data-tone={step.tone} data-path-step>
                  <span className={styles.stepNumber}>{step.n}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  <ul className={styles.demo} aria-hidden="true">
                    {step.demo.map(([glyph, label, value]) => (
                      <li key={label}>
                        <span>
                          <i>{glyph}</i>
                          {label}
                        </span>
                        <b>{value}</b>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className={styles.marquee} data-marquee aria-hidden="true">
          {[0, 1].map((row) => (
            <div key={row} className={styles.marqueeRow} data-marquee-row>
              {[
                ...places.slice(row * 12, row * 12 + 12),
                ...places.slice(row * 12, row * 12 + 12),
              ].map((place, index) => (
                <span key={index} data-outline={index % 2 === 1 || undefined}>
                  {place}
                  <i>✦</i>
                </span>
              ))}
            </div>
          ))}
        </div>

        <section className={styles.band} id="pip" aria-labelledby="pip-title">
          <div className={styles.pipGrid}>
            <div className={styles.heading} data-reveal>
              <LandingPip />
              <span className={styles.kicker}>Pip</span>
              <h2 id="pip-title">{t('pipTitle')}</h2>
              <p className={styles.lead}>{t('pipBody')}</p>
            </div>
            <PipDemo />
          </div>
        </section>

        <section className={styles.section} id="trips" aria-labelledby="trips-title">
          <div className={styles.heading} data-reveal>
            <span className={styles.kicker}>{t('examplesKicker')}</span>
            <h2 id="trips-title">{t('examplesTitle')}</h2>
          </div>
          <ul className={styles.examples}>
            {priced.map((trip) => (
              <li key={trip.id}>
                <Link href={trip.href} className={styles.example} data-reveal>
                  <DestinationPhoto
                    image={trip.image}
                    alt={imagery(`alt.${trip.image.id}` as 'alt.destination-japan')}
                    sizes="(min-width: 900px) 340px, calc(100vw - 80px)"
                    className={styles.examplePhoto}
                  />
                  <span className={styles.exampleLength}>
                    {t('suggest.days', { count: trip.days })}
                  </span>
                  <strong>{trip.name}</strong>
                  <span>{trip.places}</span>
                  <b>
                    {t('tripPrice', { amount: whole(trip.cost) })} <span aria-hidden="true">→</span>
                  </b>
                </Link>
              </li>
            ))}
          </ul>
          <p className={styles.examplesCredits}>
            {t('tripsNote', { date: monthYear(pricedOn, 'long') })} {imagery('credits')}{' '}
            {priced.map(({ image }, index) => (
              <span key={image.id}>
                {index > 0 ? ' · ' : ''}
                <a href={image.sourceUrl} rel="noopener noreferrer" target="_blank">
                  {image.author}
                </a>{' '}
                (
                <a href={image.licenceUrl} rel="license noopener noreferrer" target="_blank">
                  {image.licence}
                </a>
                )
              </span>
            ))}
          </p>
        </section>

        <section className={styles.band} id="why" aria-labelledby="why-title">
          <div className={styles.why}>
            <div className={styles.heading} data-reveal>
              <span className={styles.kicker}>{t('whyKicker')}</span>
              <h2 id="why-title">{t('whyTitle')}</h2>
            </div>
            <ul className={styles.whyRows}>
              {([1, 2, 3, 4, 5] as const).map((n) => (
                <li key={n} data-reveal>
                  <h3>{t(`why${n}`)}</h3>
                  <p>
                    <b>{t('whyChat')}</b>
                    {t(`why${n}Chat`)}
                  </p>
                  <p data-ours>
                    <b>{SITE_NAME}</b>
                    {t(`why${n}Ours`)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={styles.section} id="phone" aria-labelledby="phone-title">
          <div className={phone.grid}>
            <div data-reveal>
              <div className={styles.heading}>
                <span className={styles.kicker}>{t('phone.kicker')}</span>
                <h2 id="phone-title">{t('phone.title')}</h2>
                <p className={styles.lead}>{t('phone.body')}</p>
              </div>
              <ol className={phone.steps}>
                {([1, 2, 3] as const).map((n) => (
                  <li key={n}>
                    <h3>{t(`phone.step${n}`)}</h3>
                    <p>{t(`phone.step${n}Body`)}</p>
                  </li>
                ))}
              </ol>
              <p className={phone.note}>{t('phone.note')}</p>
            </div>
            <LandingPhone />
          </div>
        </section>

        <section className={styles.section} id="pricing" aria-labelledby="pricing-title">
          <Pricing currency={prices} />
        </section>

        <section className={styles.band} id="faq" aria-labelledby="faq-title">
          <div className={styles.faq}>
            <h2 id="faq-title">{t('faqTitle')}</h2>
            {([1, 2, 3, 5, 6, 7, 8] as const).map((n) => (
              <details key={n} className={styles.question}>
                <summary>
                  {t(`faq${n}Q`)}
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{t(`faq${n}A`, faqValues)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={styles.closing} id="start" aria-labelledby="start-title">
          <h2 id="start-title" data-words>
            <Words text={t('closeTitle')} />
          </h2>
          <p>{t('closeBody')}</p>
          <div className={styles.heroActions}>
            <TrackedLink href="#planner" className={styles.cta} event="cta_click">
              {t('heroCta')} <span aria-hidden="true">→</span>
            </TrackedLink>
            <Link href="/login" className={styles.heroGhost}>
              {t('closeLogin')}
            </Link>
          </div>
        </section>
        {/* For visitors not ready to sign up: below "Try free", never instead of it. Off until the owner says. */}
        {isInterestListEnabled() ? (
          <div className={styles.band}>
            <InterestListForm source="landing" locale={locale === 'pt-BR' ? 'pt-BR' : 'en'} />
          </div>
        ) : null}
        <LandingReveal />
        <LandingScroll />
        <LandingAnchors />
      </main>
      <StickyCta label={t('stickyCta')} note={t('stickyNote')} />

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span className={styles.brand}>
            <Logomark className={styles.brandRing} onDark />
            <span>{SITE_NAME}</span>
          </span>
          <span>{t('footTagline')}</span>
          <span>{t('mapAttribution')}</span>
          <nav className={styles.footerLinks} aria-label={SITE_NAME}>
            <Link href="/terms">{t('footTerms')}</Link>
            <Link href="/privacy">{t('footPrivacy')}</Link>
            <Link href="/login">{t('navLogin')}</Link>
            <ConsentLink label={t('cookiePrefs')} />
          </nav>
        </div>
      </footer>
    </div>
  );
}
