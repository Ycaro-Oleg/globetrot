'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { addPlace } from '../../days/actions';
import { DAY_PLAN_EVENT } from '../../days/day-plan-event';
import styles from './trip.module.css';

/** A famous sight's usual visit: the Days screen starts it at an hour, and the person changes it there. */
const VISIT_MINUTES = 60;

/**
 * The plus that adds a recommended place to the places to see ("No day" of its stop). The Days view on the page
 * picks the new plan up at once; the button then shows a tick.
 */
export function AddPlaceButton({
  tripId,
  stopId,
  name,
  overlay = false,
}: {
  tripId: string;
  stopId: string;
  name: string;
  /** Over a photo (the gallery), not beside a name. */
  overlay?: boolean;
}) {
  const t = useTranslations('workspace');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [status, setStatus] = useState('');

  const add = async () => {
    setState('busy');
    const plan = await addPlace(tripId, { name, destinationId: stopId, minutes: VISIT_MINUTES });
    if (!plan) {
      setState('idle');
      setStatus(t('placeAddError'));
      return;
    }
    setState('done');
    window.dispatchEvent(new CustomEvent(DAY_PLAN_EVENT, { detail: plan }));
    setStatus(t('placeAdded', { name }));
  };

  return (
    <>
      <button
        type="button"
        className={styles.placeAdd}
        data-overlay={overlay ? '' : undefined}
        data-done={state === 'done' ? '' : undefined}
        aria-label={state === 'done' ? t('placeAddedShort', { name }) : t('placeAdd', { name })}
        disabled={state !== 'idle'}
        onClick={() => void add()}
      >
        <span aria-hidden="true">{state === 'done' ? '✓' : '+'}</span>
      </button>
      <span className="sr-only" role="status">
        {status}
      </span>
    </>
  );
}
