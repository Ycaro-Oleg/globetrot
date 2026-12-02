'use client';

import {
  CITY_TRANSPORTS,
  ESTIMATE_MAX_PEOPLE,
  ESTIMATE_RESEARCHED_ON,
  formatMoney,
  minorUnitExponent,
  STAY_KINDS,
  type CityTransport,
  type EstimateLineKind,
  type Money,
  type StayKind,
  type TripAdvice,
  type TripEstimate,
} from '@globetrot/domain';
import type { SupportedLocale } from '@globetrot/i18n';
import { useLocale, useTranslations } from 'next-intl';
import styles from './onboarding.module.css';

/** The prices the person typed over the typical ones. */
export type LineEdits = Partial<Record<EstimateLineKind, string>>;

function useWholeMoney() {
  const locale = useLocale() as SupportedLocale;
  return (value: Money) => formatMoney(value, locale, { precision: 'whole' });
}

/** A typical amount as the plain number an input starts with. */
const plain = (value: Money) =>
  String(Math.round(Number(value.amountMinor) / 10 ** minorUnitExponent(value.currency)));

function Choice({
  group,
  value,
  title,
  body,
  reason,
  total,
  checked,
  onPick,
}: {
  group: string;
  value: string;
  title: string;
  body: string;
  /** Why this one is recommended, or null when it is not. */
  reason: string | null;
  total: Money | null;
  checked: boolean;
  onPick: () => void;
}) {
  const t = useTranslations('onboarding.style');
  const fmt = useWholeMoney();
  return (
    <label className={styles.option}>
      <input type="radio" name={group} value={value} checked={checked} onChange={onPick} />
      <span className={styles.optionText}>
        <span className={styles.optionHead}>
          <strong>{title}</strong>
          {reason ? <em>{t('recommended')}</em> : null}
        </span>
        <span>{reason ?? body}</span>
      </span>
      {total ? (
        <span className={styles.optionTotal}>
          <span>{t('tripTotal')}</span>
          <strong>≈ {fmt(total)}</strong>
        </span>
      ) : null}
    </label>
  );
}

/** Where to sleep and how to get around: one choice each is recommended, with its reason and the trip's total. */
export function StyleStep({
  people,
  onPeople,
  stay,
  transport,
  advice,
  totalWith,
  onStay,
  onTransport,
}: {
  people: number;
  onPeople: (people: number) => void;
  stay: StayKind;
  transport: CityTransport;
  advice: TripAdvice;
  /** The trip's typical total with another choice, or null when there are no figures. */
  totalWith: (change: { stay?: StayKind; transport?: CityTransport }) => Money | null;
  onStay: (stay: StayKind) => void;
  onTransport: (transport: CityTransport) => void;
}) {
  const t = useTranslations('onboarding.style');
  return (
    <div className={styles.money}>
      <div className={styles.picks} role="group" aria-label={t('peopleTitle')}>
        <span>{t('peopleTitle')}</span>
        <ul>
          {Array.from({ length: ESTIMATE_MAX_PEOPLE }, (_, index) => index + 1).map((count) => (
            <li key={count}>
              <button type="button" aria-pressed={people === count} onClick={() => onPeople(count)}>
                {t('people', { count })}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <fieldset className={styles.options}>
        <legend>{t('stayTitle')}</legend>
        {STAY_KINDS.map((kind) => (
          <Choice
            key={kind}
            group="stay"
            value={kind}
            title={t(`stay.${kind}.title`)}
            body={t(`stay.${kind}.body`)}
            reason={advice.stay === kind ? t(`reason.${advice.stayReason}`) : null}
            total={totalWith({ stay: kind })}
            checked={stay === kind}
            onPick={() => onStay(kind)}
          />
        ))}
      </fieldset>
      <fieldset className={styles.options}>
        <legend>{t('transportTitle')}</legend>
        {CITY_TRANSPORTS.map((kind) => (
          <Choice
            key={kind}
            group="transport"
            value={kind}
            title={t(`transport.${kind}.title`)}
            body={t(`transport.${kind}.body`)}
            reason={advice.transport === kind ? t(`reason.${advice.transportReason}`) : null}
            total={totalWith({ transport: kind })}
            checked={transport === kind}
            onPick={() => onTransport(kind)}
          />
        ))}
      </fieldset>
    </div>
  );
}

/** The whole trip's cost in lines, each with its typical range and a field for the real price. */
export function CostLines({
  estimate,
  people,
  total,
  edits,
  place,
  flightUrl,
  onEdit,
}: {
  estimate: TripEstimate;
  people: number;
  /** The sum with the person's own prices, or null while one of them is not an amount. */
  total: Money | null;
  edits: LineEdits;
  place: string;
  flightUrl: string | null;
  onEdit: (kind: EstimateLineKind, text: string) => void;
}) {
  const t = useTranslations('onboarding.costs');
  const locale = useLocale();
  const fmt = useWholeMoney();
  const edited = Object.keys(edits).length > 0;
  const researched = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${ESTIMATE_RESEARCHED_ON}T00:00:00Z`),
  );
  return (
    <div className={styles.costs}>
      <p className={styles.costTotal} aria-live="polite">
        <span>{t('total', { people })}</span>
        <strong>{total ? `≈ ${fmt(total)}` : '…'}</strong>
        {edited ? null : (
          <span>{t('range', { low: fmt(estimate.low), high: fmt(estimate.high) })}</span>
        )}
      </p>
      {estimate.withoutTravel ? <p className={styles.warn}>{t('withoutTravel')}</p> : null}
      <ul className={styles.costLines}>
        {estimate.lines.map((line) => (
          <li key={line.kind}>
            <label htmlFor={`cost-${line.kind}`}>
              <strong>{t(`lines.${line.kind}`)}</strong>
              <span>{t('lineRange', { low: fmt(line.low), high: fmt(line.high) })}</span>
            </label>
            <span className={styles.moneyInput}>
              <span aria-hidden="true">{line.middle.currency}</span>
              <input
                id={`cost-${line.kind}`}
                inputMode="decimal"
                autoComplete="off"
                value={edits[line.kind] ?? plain(line.middle)}
                onChange={(event) => onEdit(line.kind, event.target.value)}
              />
            </span>
            {line.kind === 'flight' && flightUrl ? (
              <a href={flightUrl} target="_blank" rel="noopener noreferrer">
                {t('checkFlight')} <span aria-hidden="true">↗</span>
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        {t(estimate.precision === 'city' ? 'fromCity' : 'fromCountry', { place })}{' '}
        {t('notAQuote', { date: researched })}
      </p>
    </div>
  );
}
