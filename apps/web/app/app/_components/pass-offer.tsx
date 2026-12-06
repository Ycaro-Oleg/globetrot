import { formatMoney, money, type PriceCurrency } from '@globetrot/domain';
import { useLocale, useTranslations } from 'next-intl';
import type { BillingView } from '../../../lib/billing';
import { tripPassPrice } from '../../../lib/plan-config';
import { TrackedLink } from '../../tracked-link';
import { PassOfferSeen } from './pass-offer-tracking';
import styles from './pass-offer.module.css';

/** Whether this trip's pass is worth offering: to its owner, without a paid plan and without a pass on it. */
export function canOfferPass(
  billing: BillingView | null,
  trip: { readonly id: string; readonly role: string },
): billing is BillingView {
  if (!billing || trip.role !== 'owner') return false;
  if (billing.access === 'explorer' || billing.access === 'voyager') return false;
  return !billing.passes.some((pass) => pass.tripId === trip.id);
}

/**
 * One quiet line offering the trip's pass (ADR-0044), after the answer it follows from: under "you can go" on the
 * Budget (`answer`) and under the plan until departure (`steps`). It names what the pass adds even in the free week,
 * the emails, and its price. Seen and followed are counted (`pass_offer_seen`, `pass_offer_click`).
 */
export function PassOffer({
  tripId,
  currency,
  after,
}: {
  tripId: string;
  currency: PriceCurrency;
  after: 'answer' | 'steps';
}) {
  const t = useTranslations('tripPass');
  const locale = useLocale();
  const price = formatMoney(money(tripPassPrice(currency), currency), locale, {
    precision: 'full',
  });
  return (
    <p className={styles.offer}>
      {t(after === 'answer' ? 'offerAnswer' : 'offerSteps', { price })}{' '}
      <TrackedLink event="pass_offer_click" href={`/app/trips/${tripId}#pass`}>
        {t('offerLink')}
      </TrackedLink>
      <PassOfferSeen tripId={tripId} after={after} />
    </p>
  );
}
