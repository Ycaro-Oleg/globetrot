'use client';

import { formatLocalDate, type SupportedLocale } from '@globetrot/i18n';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';
import type { DepartureData } from '../../../lib/trips';
import { setDepartureStep } from '../today/actions';
import styles from './departure-plan.module.css';

type Step = DepartureData['steps'][number];
/** Steps shown before "see the whole plan": enough to act, not enough to weigh. */
const SHOWN = 3;

/**
 * "Until departure" (ADR-0044): what to buy and do, each with its date, the next ones first. Without a first day it
 * asks for one; on the free plan it shows the next step and says what the pass adds.
 */
export function DeparturePlan({
  tripId,
  plan,
  canEdit,
  offer = null,
}: {
  tripId: string;
  plan: DepartureData;
  canEdit: boolean;
  /** The trip's pass, offered under the whole plan; the free plan's line about the locked steps already does. */
  offer?: ReactNode;
}) {
  const t = useTranslations('departure');
  const locale = useLocale() as SupportedLocale;
  const id = useId();
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const card = useRef<HTMLElement>(null);

  // The emails open the page here. It arrives in parts, so the browser has often looked for the card before it was
  // there; someone who already scrolled stays where they are.
  useEffect(() => {
    if (window.location.hash === '#departure' && window.scrollY < 8) card.current?.scrollIntoView();
  }, []);

  if (plan.startDate && plan.total === 0) return null;
  const left = plan.steps.filter((step) => !step.done);
  const done = plan.steps.filter((step) => step.done);
  const rest = [...left.slice(SHOWN), ...done];

  const toggle = (step: Step) =>
    startTransition(async () => {
      setFailed(!(await setDepartureStep(tripId, step.key, !step.done)));
    });
  const row = (step: Step) => (
    <li
      key={step.key}
      data-done={step.done || undefined}
      data-due={(step.due && !step.done) || undefined}
    >
      <label>
        <input
          type="checkbox"
          checked={step.done}
          disabled={pending || !canEdit}
          onChange={() => toggle(step)}
        />
        <span>
          <strong>{t(`steps.${step.key}.title`)}</strong>
          <small>{t(`steps.${step.key}.body`)}</small>
        </span>
      </label>
      <time dateTime={step.dueOn}>
        {step.done
          ? t('done')
          : step.due
            ? t('now')
            : t('by', {
                date: formatLocalDate(step.dueOn, locale, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                }),
              })}
      </time>
    </li>
  );

  return (
    <section ref={card} id="departure" className={styles.card} aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`}>{t('title')}</h2>
        {plan.startDate ? (
          <span>{t('progress', { done: done.length, total: plan.total })}</span>
        ) : null}
      </header>
      {!plan.startDate ? (
        <>
          <p>{t('noDate')}</p>
          {canEdit ? <Link href={`/app/trips/${tripId}`}>{t('setDate')}</Link> : null}
        </>
      ) : (
        <>
          {left.length === 0 ? <p>{t('allDone')}</p> : null}
          <ol>{left.slice(0, SHOWN).map(row)}</ol>
          {rest.length > 0 ? (
            <details>
              <summary>{t('seeAll', { count: rest.length })}</summary>
              <ol>{rest.map(row)}</ol>
            </details>
          ) : null}
          {plan.locked > 0 ? (
            <p className={styles.locked}>
              {t('locked', { count: plan.locked })} <Link href="/app/pass">{t('seePass')}</Link>
            </p>
          ) : null}
          <p className={styles.note}>{t('note')}</p>
          {plan.locked === 0 && left.length > 0 ? offer : null}
        </>
      )}
      <p role="status" aria-live="polite" className={styles.status}>
        {failed ? t('failed') : ''}
      </p>
    </section>
  );
}
