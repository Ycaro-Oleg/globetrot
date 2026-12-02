'use client';

import {
  adviseTrip,
  ESTIMATE_LINE_CATEGORY,
  estimateTrip,
  formatMoney,
  isCurrencyCode,
  sum,
  toDecimalString,
  toLocalDate,
  type CityTransport,
  type ExpenseCategory,
  type Money,
  type StayKind,
} from '@globetrot/domain';
import { formatYearMonth, type SupportedLocale } from '@globetrot/i18n';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { track } from '../../lib/analytics';
import { confetti } from '../../lib/confetti';
import { flightSearchUrl } from '../../lib/flight-search';
import { parseTypedAmount } from '../../lib/typed-amount';
import { livePlan } from '../app/(trip)/budget/budget-plan';
import { Logomark } from '../logomark';
import { SITE_NAME } from '../site';
import { currencyOptions } from '../settings/options';
import { finishOnboarding, type OnboardingPlace } from './actions';
import { CityPicker } from './city-picker';
import { CostLines, StyleStep, type LineEdits } from './cost-steps';
import { TripPip } from './trip-pip';
import { TripVisual } from './trip-visual';
import { DEFAULT_DAYS, nightsOf, rangeOf, TripDates, type TripRange } from './trip-dates';
import styles from './onboarding.module.css';

const WHERE = 0;
const WHEN = 1;
const STYLE = 2;
const COST = 3;
const SAVINGS = 4;
const LAST = 5;

function todayLocal() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return toLocalDate(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
}

/**
 * The first day the money is ready by: today, as many months later as the saving takes. It is in the month the answer
 * names; a day that month does not have falls early in the next one.
 */
function readyDay(today: string, months: number) {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1 + months, day)).toISOString().slice(0, 10);
}

/**
 * The first trip for someone who has no idea what it costs (ADR-0043): where from and to, when, how they travel (with
 * a recommended choice), what the whole trip typically costs, what they can save, and the answer. Someone who built a
 * plan on the landing skips this altogether (`/app/start`). The answer uses the domain's savings rule on the estimate,
 * or on the total the person typed. "Open my map" creates the real trip through the API and opens the board.
 */
export function OnboardingFlow({
  currency,
  homeCity: initialHomeCity,
  homePoint = null,
  homeCountry = null,
  pipOptIn: initialPip,
  draft = null,
  land = '',
}: {
  /** The world's countries as one SVG path (drawn on the server), for the live trip map. */
  land?: string;
  currency: string;
  homeCity: string;
  homePoint?: { latitude: number; longitude: number } | null;
  /** The country of `homePoint`, so a flight within Brazil is estimated as one. */
  homeCountry?: string | null;
  pipOptIn: boolean;
  /** Numbers tried on the landing page's "Can I go?", to start the savings step with. */
  draft?: { saved: string; monthly: string; currency: string | null } | null;
}) {
  const t = useTranslations('onboarding');
  const locale = useLocale() as SupportedLocale;
  const [step, setStep] = useState(WHERE);
  const [home, setHome] = useState<OnboardingPlace | null>(
    initialHomeCity
      ? {
          key: null,
          name: initialHomeCity,
          countryCode: homeCountry,
          region: null,
          latitude: homePoint?.latitude ?? null,
          longitude: homePoint?.longitude ?? null,
        }
      : null,
  );
  const [destination, setDestination] = useState<OnboardingPlace | null>(null);
  const [range, setRange] = useState<TripRange | null>(null);
  const nights = nightsOf(range);
  const month = range ? range.start.slice(0, 7) : null;
  // The trip's money starts in the currency the person saves in (ADR-0043), or the one picked on the landing page.
  const [tripCurrency, setTripCurrency] = useState(draft?.currency ?? currency);
  const [direction, setDirection] = useState(1);
  const content = useRef<HTMLDivElement>(null);
  const answerCard = useRef<HTMLDivElement>(null);
  // Null means the recommended choice, which follows the trip's length.
  const [pickedStay, setPickedStay] = useState<StayKind | null>(null);
  const [pickedTransport, setPickedTransport] = useState<CityTransport | null>(null);
  const [people, setPeople] = useState(1);
  const [edits, setEdits] = useState<LineEdits>({});
  const [ownTotal, setOwnTotal] = useState<string | null>(null);
  const [firstFlight, setFirstFlight] = useState(false);
  const [saved, setSaved] = useState(draft?.saved ?? '0');
  const [monthly, setMonthly] = useState(draft?.monthly ?? '300');
  const pip = initialPip;
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(todayLocal);
  const [pending, startTransition] = useTransition();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
    // Each step slides in from the side it comes from (GSAP), unless the person asked for less motion.
    const element = content.current;
    if (
      !element ||
      document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    let cancelled = false;
    void import('gsap').then(({ gsap }) => {
      if (cancelled) return;
      gsap.fromTo(
        element.children,
        { opacity: 0, x: 28 * direction },
        {
          opacity: 1,
          x: 0,
          duration: 0.45,
          ease: 'power3.out',
          stagger: 0.05,
          clearProps: 'transform,opacity',
        },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [step, direction]);

  // The answer lands with a pop; a "yes" throws confetti.
  useEffect(() => {
    const card = answerCard.current;
    if (step !== LAST || !card) return;
    if (
      document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    void import('gsap').then(({ gsap }) => {
      gsap.fromTo(
        card,
        { scale: 0.9, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.6, delay: 0.25, ease: 'back.out(2)' },
      );
    });
    if (card.dataset.ok !== undefined) {
      const timer = window.setTimeout(
        () => void confetti(card, { x: card.clientWidth / 2, y: 30 }),
        600,
      );
      return () => window.clearTimeout(timer);
    }
  }, [step]);

  // Prices typed for another trip (or another currency) say nothing about this one.
  const changeTrip = (change: () => void) => {
    change();
    setEdits({});
    setError(null);
  };

  const fmt = (value: Money) => formatMoney(value, locale, { precision: 'whole' });
  const parse = (text: string) => parseTypedAmount(text, tripCurrency, locale);
  const savedMoney = parse(saved.trim() || '0');
  const monthlyMoney = parse(monthly.trim() || '0');

  const days = nights + 1;
  const advice = adviseTrip({ days, people });
  const stay = pickedStay ?? advice.stay;
  const transport = pickedTransport ?? advice.transport;
  const estimateWith = (change: { stay?: StayKind; transport?: CityTransport } = {}) =>
    destination && range && isCurrencyCode(tripCurrency)
      ? estimateTrip({
          origin: home,
          destination,
          days,
          people,
          stay,
          transport,
          currency: tripCurrency,
          ...change,
        })
      : null;
  const estimate = estimateWith();
  // Without figures for the place or the currency, the person types the total.
  const typesTotal = ownTotal !== null || estimate === null;
  // Each line as it stands (typical, or the price typed over it); null while one is not an amount.
  const lines = ((): { category: ExpenseCategory; amount: Money }[] | null => {
    if (typesTotal) return null;
    const all: { category: ExpenseCategory; amount: Money }[] = [];
    for (const line of estimate.lines) {
      const typed = edits[line.kind];
      const amount = typed === undefined ? line.middle : parse(typed);
      if (!amount) return null;
      all.push({ category: ESTIMATE_LINE_CATEGORY[line.kind], amount });
    }
    return all;
  })();
  const total = ((): Money | null => {
    if (typesTotal) return parse(ownTotal ?? '');
    if (!lines) return null;
    return sum(
      lines.map((line) => line.amount),
      estimate.middle.currency,
    );
  })();
  const flies = estimate?.lines.some((line) => line.kind === 'flight') ?? false;

  const validate = (): string | null => {
    if (step === WHERE && !destination) return t('errDest');
    if (step === WHEN && (!range || nights < 1)) return t('errDates');
    if (step === COST && (!total || total.amountMinor <= 0n)) return t('errEstimate');
    if (step === SAVINGS && (!savedMoney || !monthlyMoney)) return t('errSavings');
    return null;
  };
  const next = (event?: FormEvent) => {
    event?.preventDefault();
    const problem = validate();
    setError(problem);
    if (problem) return;
    if (step < LAST) {
      // Someone who does not know when yet can still go on: a few days, some months ahead.
      if (step === WHERE && !range) setRange(rangeOf(DEFAULT_DAYS));
      // How many people who sign up get to see their trip's price: no amounts, no places.
      if (step + 1 === COST && estimate) track('estimate_shown');
      setDirection(1);
      setStep(step + 1);
      return;
    }
    if (!destination || !range || !total || !savedMoney || !monthlyMoney) return;
    // `first_trip` and `trip_created` are counted by the server action once the trip exists, not on the click.
    startTransition(async () => {
      const result = await finishOnboarding({
        idempotencyKey,
        homeCity: home?.name ?? '',
        homePoint:
          home && home.latitude !== null && home.longitude !== null
            ? { latitude: home.latitude, longitude: home.longitude }
            : null,
        destination,
        startDate: range.start,
        nights,
        currency: tripCurrency,
        estimate: toDecimalString(total),
        lines: (lines ?? [])
          .filter((line) => line.amount.amountMinor > 0n)
          .map((line) => ({ category: line.category, amount: toDecimalString(line.amount) })),
        saved: toDecimalString(savedMoney),
        monthly: toDecimalString(monthlyMoney),
        domestic: Boolean(home?.countryCode) && home?.countryCode === destination.countryCode,
        firstFlight: flies && firstFlight,
        pipOptIn: pip,
      });
      if (result?.error) setError(t('finishError'));
    });
  };

  const answer = (() => {
    if (!destination || !range || !month || !total || !savedMoney || !monthlyMoney) return null;
    const plan = livePlan({
      total,
      saved: savedMoney,
      monthly: monthlyMoney,
      startDate: toLocalDate(range.start),
      today,
    });
    const when = formatYearMonth(month, locale);
    if (plan.status === 'fully-saved')
      return {
        ok: true,
        lead: t('leadYes'),
        rest: t('restAlready', { place: destination.name }),
        plan,
      };
    if (plan.readyMonth === null)
      return { ok: false, lead: t('leadNotYet'), rest: t('restSetMonthly'), plan };
    if (plan.onTime === false)
      return {
        ok: false,
        lead: t('leadNotYet'),
        rest: t('restLate', {
          ready: formatYearMonth(plan.readyMonth, locale),
          needed: plan.monthlyNeeded ? fmt(plan.monthlyNeeded) : fmt(monthlyMoney),
          month: when,
        }),
        plan,
      };
    return {
      ok: true,
      lead: t('leadYes'),
      rest: t('restYes', {
        place: destination.name,
        month: when,
        amount: fmt(monthlyMoney),
        ready: formatYearMonth(plan.readyMonth, locale),
      }),
      plan,
    };
  })();

  // Pip's line on the map for this step, reacting to what was just picked (none on its own intro step, and
  // none on the answer when the person turned Pip off).
  const guide = (() => {
    if (step === WHERE)
      return destination ? t('guideDestSet', { place: destination.name }) : t('guideDest');
    if (step === WHEN) return nights > 0 ? t('guideDatesSet', { count: nights }) : t('guideDates');
    if (step === STYLE) return t('guideStyle');
    if (step === COST) return t('guideCost');
    if (step === SAVINGS) return t('guideMoney');
    if (step === LAST && answer) return answer.ok ? t('guideYes') : t('guideNotYet');
    return null;
  })();

  const kicker =
    step === LAST ? t('answerKicker') : t('stepLabel', { step: step + 1, total: LAST });

  return (
    <div className={styles.page}>
      <form className={styles.panel} onSubmit={next} noValidate>
        <header className={styles.top}>
          <Link href="/app" className={styles.brand}>
            <Logomark className={styles.brandRing} />
            <span>{SITE_NAME}</span>
          </Link>
          <span className={styles.skip}>{t('skipNote')}</span>
        </header>

        <div className={styles.progress} aria-hidden="true">
          {[WHERE, WHEN, STYLE, COST, SAVINGS].map((i) => (
            <span key={i} data-on={i <= step || undefined} />
          ))}
        </div>

        <div className={styles.stepBody} ref={content}>
          <div className={styles.question}>
            <span className={styles.kicker}>{kicker}</span>
            <h1 ref={heading} tabIndex={-1}>
              {
                [
                  t('destTitle'),
                  t('whenTitle'),
                  t('style.title'),
                  t('costs.title'),
                  t('moneyTitle'),
                  t('answerTitle'),
                ][step]
              }
            </h1>
            <p>
              {
                [
                  t('destBody'),
                  t('whenBody'),
                  t('style.body'),
                  t(estimate ? 'costs.body' : 'costs.bodyUnknown', {
                    place: destination?.name ?? '',
                    people,
                  }),
                  t('moneyBody'),
                  t('answerBody'),
                ][step]
              }
            </p>
          </div>

          {step === WHERE ? (
            <div className={styles.places}>
              <CityPicker
                id="onboarding-home"
                label={t('originLabel')}
                hint={t('originHint')}
                placeholder={t('originPlaceholder')}
                chosen={home}
                onChoose={(place) => changeTrip(() => setHome(place))}
                allowTyped
              />
              <CityPicker
                id="onboarding-destination"
                label={t('destLabel')}
                placeholder={t('destPlaceholder')}
                chosen={destination}
                onChoose={(place) => changeTrip(() => setDestination(place))}
                picks
                allowTyped
              />
              <p className={styles.credit}>{t('citiesCredit')}</p>
            </div>
          ) : null}

          {step === WHEN ? (
            <TripDates value={range} onChange={(next) => changeTrip(() => setRange(next))} />
          ) : null}

          {step === STYLE ? (
            <StyleStep
              people={people}
              onPeople={(count) => changeTrip(() => setPeople(count))}
              stay={stay}
              transport={transport}
              advice={advice}
              totalWith={(change) => estimateWith(change)?.middle ?? null}
              onStay={(kind) => changeTrip(() => setPickedStay(kind))}
              onTransport={(kind) => changeTrip(() => setPickedTransport(kind))}
            />
          ) : null}

          {step === COST ? (
            <div className={styles.money}>
              {estimate && !typesTotal ? (
                <CostLines
                  estimate={estimate}
                  people={people}
                  total={total}
                  edits={edits}
                  place={destination?.name ?? ''}
                  flightUrl={
                    home && destination && range
                      ? flightSearchUrl({
                          from: home.name,
                          to: destination.name,
                          start: range.start,
                          end: range.end,
                          currency: tripCurrency,
                          locale,
                        })
                      : null
                  }
                  onEdit={(kind, text) => {
                    setEdits((now) => ({ ...now, [kind]: text }));
                    setError(null);
                  }}
                />
              ) : (
                <label className={styles.field}>
                  <span>{t('estimateLabel')}</span>
                  <span className={styles.moneyInput}>
                    <span aria-hidden="true">≈ {tripCurrency}</span>
                    <input
                      id="onboarding-estimate"
                      inputMode="decimal"
                      autoComplete="off"
                      value={ownTotal ?? ''}
                      onChange={(event) => {
                        setOwnTotal(event.target.value);
                        setError(null);
                      }}
                    />
                  </span>
                  <small>{t('estimateHint', { people })}</small>
                </label>
              )}
              {estimate ? (
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => {
                    setOwnTotal(typesTotal ? null : '');
                    setError(null);
                  }}
                >
                  {t(typesTotal ? 'costs.useEstimate' : 'costs.knowTotal')}
                </button>
              ) : null}
              <label className={styles.field}>
                <span>{t('currencyLabel')}</span>
                <select
                  id="onboarding-currency"
                  value={tripCurrency}
                  onChange={(event) => {
                    const picked = event.target.value;
                    changeTrip(() => {
                      setTripCurrency(picked);
                      setOwnTotal(null);
                    });
                  }}
                >
                  {currencyOptions(locale).map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <small>{t('currencyHint')}</small>
              </label>
            </div>
          ) : null}

          {step === SAVINGS ? (
            <div className={styles.money}>
              <label className={styles.field}>
                <span>{t('savedLabel')}</span>
                <span className={styles.moneyInput}>
                  <span aria-hidden="true">{tripCurrency}</span>
                  <input
                    id="onboarding-saved"
                    inputMode="decimal"
                    autoComplete="off"
                    value={saved}
                    onChange={(event) => setSaved(event.target.value)}
                  />
                </span>
              </label>
              <label className={styles.field}>
                <span>{t('monthlyLabel')}</span>
                <span className={styles.moneyInput}>
                  <span aria-hidden="true">{tripCurrency}</span>
                  <input
                    id="onboarding-monthly"
                    inputMode="decimal"
                    autoComplete="off"
                    value={monthly}
                    onChange={(event) => setMonthly(event.target.value)}
                  />
                </span>
              </label>
            </div>
          ) : null}

          {step === LAST && answer ? (
            <div
              ref={answerCard}
              className={styles.answer}
              data-ok={answer.ok || undefined}
              aria-live="polite"
            >
              <p className={styles.sentence}>
                <span className={styles.lead}>{answer.lead}</span> {answer.rest}
              </p>
              <p className={styles.note}>
                {t('answerSub', {
                  estimate: fmt(total!),
                  nights,
                  people,
                  left: fmt(answer.plan.left),
                  done: answer.plan.left.amountMinor === 0n ? 'yes' : 'no',
                })}
              </p>
              {answer.plan.onTime === false && answer.plan.readyMonth ? (
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() =>
                    setRange(rangeOf(days, readyDay(today, answer.plan.monthsNeeded!)))
                  }
                >
                  {t('moveTrip', {
                    month: formatYearMonth(
                      readyDay(today, answer.plan.monthsNeeded!).slice(0, 7),
                      locale,
                    ),
                  })}
                </button>
              ) : null}
            </div>
          ) : null}
          {step === LAST && flies ? (
            <label className={styles.firstFlight}>
              <input
                type="checkbox"
                checked={firstFlight}
                onChange={(event) => setFirstFlight(event.target.checked)}
              />
              <span>
                <strong>{t('firstFlight.label')}</strong>
                <span>{t('firstFlight.body')}</span>
              </span>
            </label>
          ) : null}
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.actions}>
          {step > 0 ? (
            <button
              type="button"
              className={styles.back}
              onClick={() => {
                setError(null);
                setDirection(-1);
                setStep(step - 1);
              }}
            >
              {t('back')}
            </button>
          ) : null}
          <button type="submit" className={styles.cta} disabled={pending}>
            {pending
              ? t('creating')
              : step === SAVINGS
                ? t('seeAnswer')
                : step === LAST
                  ? t('openMap')
                  : t('continue')}
          </button>
        </div>
      </form>

      <aside className={styles.visual} aria-label={t('summary')} data-step={step}>
        {land ? (
          <TripVisual
            land={land}
            home={
              home && home.latitude !== null && home.longitude !== null
                ? { name: home.name, latitude: home.latitude, longitude: home.longitude }
                : null
            }
            destination={
              destination && destination.latitude !== null && destination.longitude !== null
                ? {
                    name: destination.name,
                    latitude: destination.latitude,
                    longitude: destination.longitude,
                  }
                : null
            }
          />
        ) : null}
        {guide ? <TripPip line={guide} cheer={step === LAST && answer?.ok === true} /> : null}
        <div className={styles.summary} data-covers-map>
          <span className={styles.summaryKicker}>{t('yourTrip')}</span>
          <dl>
            <div>
              <dt>{t('from')}</dt>
              <dd>{home?.name || t('none')}</dd>
            </div>
            <div>
              <dt>{t('to')}</dt>
              <dd>{destination?.name ?? t('none')}</dd>
            </div>
            <div>
              <dt>{t('when')}</dt>
              <dd>
                {month && nights > 0
                  ? `${formatYearMonth(month, locale)} · ${t('nightsValue', { count: nights })}`
                  : t('none')}
              </dd>
            </div>
            <div>
              <dt>{t('cost')}</dt>
              <dd>{step >= STYLE && total ? `≈ ${fmt(total)}` : t('none')}</dd>
            </div>
            <div>
              <dt>{t('perMonth')}</dt>
              <dd>{step >= SAVINGS && monthlyMoney ? fmt(monthlyMoney) : t('none')}</dd>
            </div>
          </dl>
        </div>
      </aside>
    </div>
  );
}
