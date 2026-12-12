'use client';

import { formatMoney, money, TRIAL_TERMS, type PriceCurrency } from '@globetrot/domain';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  annualSaving,
  featureValues,
  monthlyOfAnnual,
  PLAN_FEATURES,
  offeredPlans,
  TOP_UP,
  topUpPrice,
  TRIP_PASS,
  tripPassPrice,
  type PlanCardId,
} from '../lib/plan-config';
import { LazyPipAvatar as PipAvatar } from './app/_components/lazy-pip-avatar';
import styles from './landing.module.css';
import { TrackedLink } from './tracked-link';

const PLANE =
  'M15 0 L-6 -3.4 L-11 -13 L-15 -13 L-11 -2.6 L-17 -1.8 L-20 -6.5 L-23 -6.5 L-21 0 L-23 6.5 L-20 6.5 L-17 1.8 L-11 2.6 L-15 13 L-11 13 L-6 3.4 Z';

/** Each plan's cabin window: more of Pip in the better seats. */
const SKY: Record<PlanCardId, string> = { free: 'dawn', explorer: 'day', voyager: 'night' };

/** Sign up (or straight on, for someone signed in), then the purchase that was chosen, not a generic page. */
const afterSignUp = (path: string) => `/signup?next=${encodeURIComponent(path)}`;

function Plane({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="-26 -16 44 32" aria-hidden="true">
      <path d={PLANE} />
    </svg>
  );
}

/**
 * The plans and the trip pass. The year comes picked, shown as a month's price with the whole payment under it; the
 * currency is the language's (ADR-0043), so there is nothing to choose but the period. Every button leads to its own
 * purchase. Pip sits at each plan's window, since the plans differ mostly in how much of it they bring, and the pass
 * is a boarding pass. The pass comes first: it is the offer for one trip (ADR-0044).
 */
export function Pricing({
  currency,
  waitlist = false,
}: {
  currency: PriceCurrency;
  /** Waitlist mode (ADR-0045): nothing can be bought yet, so every button joins the waitlist on `/signup`. */
  waitlist?: boolean;
}) {
  const t = useTranslations('landing');
  const p = useTranslations('plans');
  const locale = useLocale();
  const [annual, setAnnual] = useState(true);
  // A plane crosses the cards when the period changes, never on its own.
  const [flights, setFlights] = useState(0);
  const price = (minor: bigint) =>
    formatMoney(money(minor, currency), locale, { precision: minor === 0n ? 'whole' : 'full' });
  const pick = (next: boolean) => {
    if (next === annual) return;
    setAnnual(next);
    setFlights((count) => count + 1);
  };
  const [from, to] = locale === 'pt-BR' ? ['FOR', 'GRU'] : ['JFK', 'LIS'];

  return (
    <>
      <div className={styles.pricingHead}>
        <span className={styles.kicker}>{t('pricingKicker')}</span>
        <h2 id="pricing-title">{t('pricingTitle')}</h2>
        <p>{t('pricingLead', { days: TRIAL_TERMS.days })}</p>
      </div>
      <article className={styles.boarding} aria-labelledby="pass-title" data-reveal>
        <div className={styles.boardingMain}>
          <div className={styles.boardingHead}>
            <span>{p('pass.kicker')}</span>
            <Plane />
          </div>
          <div className={styles.boardingBody}>
            <div>
              <h3 id="pass-title">{p('pass.name')}</h3>
              <p>{p('pass.tagline')}</p>
            </div>
            <div className={styles.boardingRoute} data-pass-route aria-hidden="true">
              <b>{from}</b>
              <span>
                <Plane />
              </span>
              <b>{to}</b>
            </div>
            <dl>
              <div>
                <dt>{p('pass.plan')}</dt>
                <dd>{p('pass.planValue')}</dd>
              </div>
              <div>
                <dt>{p('pass.who')}</dt>
                <dd>{p('pass.whoValue')}</dd>
              </div>
              <div>
                <dt>{p('pass.pip')}</dt>
                <dd>{p('pass.pipValue', { credits: TRIP_PASS.credits })}</dd>
              </div>
              <div>
                <dt>{p('pass.offline')}</dt>
                <dd>{p('pass.offlineValue')}</dd>
              </div>
              <div>
                <dt>{p('pass.until')}</dt>
                <dd>{p('pass.untilValue', { days: TRIP_PASS.daysAfterTrip })}</dd>
              </div>
            </dl>
          </div>
        </div>
        <div className={styles.boardingStub}>
          <p className={styles.planPrice}>
            <strong>{price(tripPassPrice(currency))}</strong>
            <span>{p('pass.once')}</span>
          </p>
          <TrackedLink
            href={waitlist ? '/signup' : afterSignUp('/app/pass')}
            className={styles.planCta}
            event="cta_click"
          >
            {waitlist ? p('waitlistCta') : p('pass.cta')}
          </TrackedLink>
          <p>{p('pass.how')}</p>
          <i className={styles.barcode} aria-hidden="true" />
        </div>
      </article>
      <div className={styles.pricingHead}>
        <h3>{t('pricingMore')}</h3>
        <div
          className={styles.billing}
          role="group"
          aria-label={p('billing')}
          data-annual={annual || undefined}
        >
          <button type="button" aria-pressed={annual} onClick={() => pick(true)}>
            {p('annual')} <b>{p('annualBadge', { percent: annualSaving(currency) })}</b>
          </button>
          <button type="button" aria-pressed={!annual} onClick={() => pick(false)}>
            {p('monthly')}
          </button>
        </div>
      </div>
      <div className={styles.plansWrap}>
        {flights > 0 ? (
          <span key={flights} className={styles.flyby} aria-hidden="true">
            <Plane />
          </span>
        ) : null}
        <ul className={styles.plans}>
          {offeredPlans(currency).map((plan) => {
            const free = plan.id === 'free';
            const shown = annual ? monthlyOfAnnual(plan.annualMinor) : plan.monthlyMinor;
            return (
              <li
                key={plan.id}
                className={styles.plan}
                data-highlighted={plan.highlighted || undefined}
              >
                <div className={styles.planTop}>
                  <div>
                    <h3>{p(`${plan.id}.name`)}</h3>
                    <p className={styles.planNote}>{p(`${plan.id}.tagline`)}</p>
                  </div>
                  <span className={styles.cabin} data-sky={SKY[plan.id]} aria-hidden="true">
                    <i key={flights} className={styles.clouds} />
                    <PipAvatar size={76} bare mood={free ? 'idle' : 'happy'} />
                    <i className={styles.shade} />
                  </span>
                </div>
                <div>
                  <p className={styles.planPrice}>
                    {!free && annual ? <s>{price(plan.monthlyMinor)}</s> : null}
                    {/* Turns like a line of a departures board when the period changes. */}
                    <strong key={String(shown)} data-turn={(!free && flights > 0) || undefined}>
                      {price(shown)}
                    </strong>
                    {free ? null : <span>{p('perMonth')}</span>}
                  </p>
                  <p className={styles.planBilled}>
                    {free
                      ? null
                      : annual
                        ? p('annualNote', { total: price(plan.annualMinor) })
                        : p('monthlyNote')}
                  </p>
                </div>
                <TrackedLink
                  href={
                    free || waitlist
                      ? '/signup'
                      : afterSignUp(
                          `/app/plan?plan=${plan.id}&interval=${annual ? 'year' : 'month'}`,
                        )
                  }
                  className={styles.planCta}
                  event="cta_click"
                >
                  {waitlist ? p('waitlistCta') : p(`${plan.id}.cta`)}
                </TrackedLink>
                <ul className={styles.features}>
                  {PLAN_FEATURES[plan.id].map((feature) => (
                    <li key={feature}>
                      <span aria-hidden="true">✓</span>
                      {p(`${plan.id}.${feature}` as 'explorer.f1', featureValues(plan))}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </div>
      <p className={styles.placeholderNote}>
        {p('topUp', { credits: TOP_UP.credits, price: price(topUpPrice(currency)) })} {p('credit')}{' '}
        <a href="#phone">{t('phone.link')}</a>
      </p>
    </>
  );
}
