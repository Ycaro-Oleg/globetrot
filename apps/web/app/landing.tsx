import {
  destinationImage,
  formatMoney,
  FREE_TERMS,
  money,
  PLAN_PRICES,
  POPULAR_PLACES,
  priceCurrencyFor,
  TRIAL_TERMS,
  TRIP_PASS,
} from '@globetrot/domain';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { isInterestListEnabled } from '../lib/flags';
import { setScaffoldLocale } from './actions';
import { DestinationPhoto } from './_imagery/destination-photo';
import { LandingLiveMap } from './landing-live-map';
import { LandingSuggest } from './landing-suggest';
import { HeroRoutes } from './landing-hero-routes';
import { LandingAnchors } from './landing-anchors';
import { LandingPip } from './landing-pip';
import { LandingReveal } from './landing-reveal';
import { LandingScroll, Words } from './landing-scroll';
import { PipDemo, Pricing } from './landing-interactive';
import { StickyCta } from './landing-sticky-cta';
import { ConsentLink } from './analytics';
import { InterestListForm } from './_interest-list/interest-list-form';
import { TrackedLink } from './tracked-link';
import { Logomark } from './logomark';
import { SITE_NAME } from './site';
import styles from './landing.module.css';

/** Which copyable example trip each card opens (application/examples). */
const EXAMPLES = [
  { n: 1, id: 'portugal' },
  { n: 2, id: 'japan' },
  { n: 3, id: 'rio-de-la-plata' },
] as const;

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

/** The illustrative Japan trip of "how it works", in round amounts of each price currency. */
const DEMO_AMOUNTS = {
  USD: { paid: 1380, confirmed: 647, estimate: 1775, saved: 1450, monthly: 900 },
  BRL: { paid: 7950, confirmed: 3730, estimate: 10230, saved: 13900, monthly: 2000 },
} as const;

/**
 * The public landing page (white palette, ADR-0035): a light hero over the blue halftone world, how it works in
 * three steps, Pip with a live approve / dismiss demo, copyable example trips, placeholder pricing and a FAQ.
 * Amounts start in `currency` (ADR-0043): the calculator in it when it offers it, examples and prices in reais or
 * US dollars.
 */
export function Landing({ currency }: { currency: string }) {
  const t = useTranslations('landing');
  const auth = useTranslations('auth');
  const imagery = useTranslations('imagery');
  const locale = useLocale();
  const exampleImages = EXAMPLES.map(({ id }) => destinationImage('example', id)!);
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
  const prices = priceCurrencyFor(currency);
  const demo = DEMO_AMOUNTS[prices];
  const whole = (amount: number) =>
    formatMoney(money(BigInt(amount) * 100n, prices), locale, { precision: 'whole' });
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
        ['1', t('demoCity1'), t('demoNights', { count: 4 })],
        ['2', t('demoCity2'), t('demoNights', { count: 4 })],
        ['3', t('demoCity3'), t('demoNights', { count: 3 })],
      ],
    },
    {
      n: '02',
      title: t('step2Title'),
      body: t('step2Body'),
      tone: 'dark',
      demo: [
        ['●', t('demoPaid'), whole(demo.paid)],
        ['✓', t('demoConfirmed'), whole(demo.confirmed)],
        ['≈', t('demoEstimate'), whole(demo.estimate)],
      ],
    },
    {
      n: '03',
      title: t('step3Title'),
      body: t('step3Body'),
      tone: 'blue',
      demo: [
        ['$', t('demoSaved'), whole(demo.saved)],
        ['+', t('demoMonthly'), whole(demo.monthly)],
        [
          '✓',
          t('demoReady'),
          new Intl.DateTimeFormat(locale, {
            month: 'short',
            year: 'numeric',
            timeZone: 'UTC',
          }).format(new Date('2027-03-15T12:00:00Z')),
        ],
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
            <TrackedLink href="/signup" className={styles.cta} event="cta_click">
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
        <LandingSuggest currency={currency} signupHref="/signup?next=%2Fapp%2Fstart" />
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
            {EXAMPLES.map(({ n, id }, index) => (
              <li key={id}>
                <Link
                  href={`/signup?next=${encodeURIComponent(`/app/trips?example=${id}`)}`}
                  className={styles.example}
                  data-reveal
                >
                  <DestinationPhoto
                    image={exampleImages[index]!}
                    alt={imagery(`alt.${exampleImages[index]!.id}` as 'alt.example-japan')}
                    sizes="(min-width: 900px) 340px, calc(100vw - 80px)"
                    className={styles.examplePhoto}
                  />
                  <span className={styles.exampleLength}>{t(`trip${n}Length`)}</span>
                  <strong>{t.rich(`trip${n}Title`, { accent })}</strong>
                  <span>{t(`trip${n}Body`)}</span>
                  <b>
                    {t('examplesUse')} <span aria-hidden="true">→</span>
                  </b>
                </Link>
              </li>
            ))}
          </ul>
          <p className={styles.examplesCredits}>
            {imagery('credits')}{' '}
            {exampleImages.map((image, index) => (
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

        <section className={styles.section} id="pricing" aria-labelledby="pricing-title">
          <Pricing initialCurrency={prices} />
        </section>

        <section className={styles.band} id="faq" aria-labelledby="faq-title">
          <div className={styles.faq}>
            <h2 id="faq-title">{t('faqTitle')}</h2>
            {([5, 6, 7, 8] as const).map((n) => (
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
            <TrackedLink href="/signup" className={styles.cta} event="cta_click">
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
