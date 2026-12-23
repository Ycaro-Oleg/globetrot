import {
  destinationPlaces,
  destinationImage,
  estimatePlan,
  formatMoney,
  homeCity,
  FREE_TERMS,
  money,
  PLAN_PRICES,
  suggestedDestination,
  suggestPlan,
  toCurrencyCode,
  toLocalDate,
  TRIAL_TERMS,
  TRIP_PASS,
  usualDays,
  type Money,
} from '@globetrot/domain';
import { startingCurrency } from '@globetrot/i18n';
import { ArrowRight, CalendarCheck, Check, Map, MapPinned, Sparkles, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { isInterestListEnabled, isWaitlistEnabled } from '../lib/flags';
import { setScaffoldLocale } from './actions';
import { livePlan } from './app/(trip)/budget/budget-plan';
import { REACH_PATH } from './_reach/query';
import { DestinationPhoto } from './_imagery/destination-photo';
import { LandingLiveMap } from './landing-live-map';
import { LandingSuggest } from './landing-suggest';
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

/** The trip "how it works" walks through, worked out by the same estimate as a real one. */
const DEMO_TRIP = {
  BRL: { from: 'fortaleza', to: 'sao-paulo', days: 4, monthly: 600n },
  USD: { from: 'new-york', to: 'portugal', days: 8, monthly: 300n },
} as const;

/** The free planner and its worked example use the same estimate as the trip workspace. */
export function Landing() {
  const t = useTranslations('landing');
  const auth = useTranslations('auth');
  const imagery = useTranslations('imagery');
  const reach = useTranslations('reach');
  const locale = useLocale();
  const pt = locale === 'pt-BR';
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
    credits: FREE_TERMS.credits,
    pass: price(TRIP_PASS.prices[prices]),
  };
  const accent = (chunks: React.ReactNode) => <span className={styles.accent}>{chunks}</span>;

  const benefits = [
    { Icon: MapPinned, title: t('step1Title'), body: t('step1Body') },
    { Icon: Wallet, title: t('step2Title'), body: t('step2Body') },
    { Icon: CalendarCheck, title: t('step3Title'), body: t('step3Body') },
  ];
  return (
    <div className={styles.site} data-landing>
      <section className={styles.hero} id="top" aria-labelledby="hero-title">
        <header className={styles.nav}>
          <Link href="/" className={styles.brand}>
            <Logomark className={styles.brandRing} />
            <span>{SITE_NAME}</span>
          </Link>
          <nav className={styles.navLinks} aria-label={t('navSections')}>
            <a href="#how">{t('navHow')}</a>
            <a href="#trips">{t('navExamples')}</a>
            <a href="#pricing">{t('navPricing')}</a>
            <a href="#faq">{t('navFaq')}</a>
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
            <TrackedLink href="#planner" className={styles.navCta} event="cta_click">
              {t('navStart')}
            </TrackedLink>
          </div>
        </header>

        <div className={styles.spread}>
          <div className={styles.heroCopy}>
            <span className={styles.heroKicker}>
              <Sparkles size={18} aria-hidden="true" />
              {t('kicker')}
            </span>
            <h1 id="hero-title">{t.rich('heroTitle', { accent })}</h1>
            <p>{t('heroLead')}</p>
            <div className={styles.heroActions}>
              <TrackedLink href="#planner" className={styles.cta} event="cta_click">
                {t('heroCta')} <ArrowRight size={20} aria-hidden="true" />
              </TrackedLink>
              <a href="#see" className={styles.heroGhost}>
                <Map size={21} aria-hidden="true" /> {t('heroCta2')}
              </a>
            </div>
            <small className={styles.reassurance}>
              <Check size={16} aria-hidden="true" />
              {t('heroNote')}
            </small>
          </div>
          <div className={styles.art} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element -- precompressed two-ink print, no second lossy pass */}
            <img src="/rio-halftone.webp" alt="" width={1402} height={1122} fetchPriority="high" />
            <svg className={styles.trail} viewBox="0 0 300 150" fill="none">
              <path
                d="M7 122 C74 147 151 91 118 67 C82 41 55 143 164 106 S245 57 295 43"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeDasharray="6 7"
                strokeLinecap="round"
              />
              <circle cx="7" cy="122" r="5" fill="currentColor" />
            </svg>
          </div>
        </div>
      </section>
      <main>
        <ul className={styles.benefits}>
          {benefits.map(({ Icon, title, body }) => (
            <li key={title}>
              <Icon size={34} strokeWidth={1.7} aria-hidden="true" />
              <div>
                <strong>{title}</strong>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ul>
        <section id="how" className={styles.workshop} aria-labelledby="how-title">
          <div className={styles.plannerGrid}>
            <div className={styles.intro}>
              <div className={styles.heading}>
                <span className={styles.kicker}>{t('howKicker')}</span>
                <h2 id="how-title">{t('howTitle')}</h2>
                <p className={styles.lead}>{t('howBody')}</p>
              </div>
              <div className={styles.ticket}>
                <span>{t('demoLabel', { days: demo.days })}</span>
                <strong>
                  {pt ? demoHome.pt : demoHome.en} <ArrowRight size={20} aria-hidden="true" />{' '}
                  {pt ? demoPlace.namePt : demoPlace.name}
                </strong>
                <dl>
                  <div>
                    <dt>{t('demoTotal')}</dt>
                    <dd>{whole(demoCost.middle)}</dd>
                  </div>
                  <div>
                    <dt>{t('demoMonthly')}</dt>
                    <dd>{whole(demoMonthly)}</dd>
                  </div>
                  <div>
                    <dt>{t('demoReady')}</dt>
                    <dd>{monthYear(demoAnswer.readyMonth!, 'short')}</dd>
                  </div>
                </dl>
              </div>
            </div>
            <LandingSuggest
              key={locale}
              currency={prices}
              signupHref="/signup?next=%2Fapp%2Fstart"
            />
          </div>
        </section>

        <section className={styles.section} id="see" aria-labelledby="see-title">
          <div className={styles.heading} data-reveal>
            <span className={styles.kicker}>{t('seeKicker')}</span>
            <h2 id="see-title" data-words>
              <Words text={t('seeTitle')} />
            </h2>
            <p className={styles.seeBody}>{t('seeBody')}</p>
          </div>
          <LandingLiveMap />
          <TrackedLink href="#planner" className={styles.mapLink} event="cta_click">
            {t('mapCta')} <ArrowRight size={18} aria-hidden="true" />
          </TrackedLink>
          <Link href={REACH_PATH[pt ? 'pt' : 'en']} className={styles.mapLink}>
            {reach('landingLink')} <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </section>

        <section className={styles.band} id="pip" aria-labelledby="pip-title">
          <div className={styles.pipGrid}>
            <div className={styles.heading} data-reveal>
              <LandingPip />
              <span className={styles.kicker}>{t('navPip')}</span>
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

        <section className={styles.section} id="pricing" aria-labelledby="pricing-title">
          <Pricing currency={prices} waitlist={isWaitlistEnabled()} />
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
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative vector map */}
          <img
            src="/world-halftone-sea.svg"
            className={styles.closingWorld}
            alt=""
            loading="lazy"
            width={1322}
            height={654}
          />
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
