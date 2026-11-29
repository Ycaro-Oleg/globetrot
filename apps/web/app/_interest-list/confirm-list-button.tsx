'use client';

import { Button } from '@globetrot/ui';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { track } from '../../lib/analytics';
import { confirmInterest, type ConfirmResult } from '../../lib/leads';

/**
 * Confirming happens on this button only, never when the page loads, so a mail provider's link scanner opening
 * the email confirms nobody (double opt-in means a person pressed it). The answer replaces the button; a real
 * confirmation (not "already confirmed", not a team or test entry) counts `lead_captured` once.
 */
export function ConfirmListButton({ token }: { token: string }) {
  const t = useTranslations('interestList');
  const [state, setState] = useState<'idle' | 'pending' | 'unavailable' | ConfirmResult>('idle');
  const heading = useRef<HTMLHeadingElement>(null);
  const answered = state !== 'idle' && state !== 'pending' && state !== 'unavailable';
  useEffect(() => {
    if (answered) heading.current?.focus();
  }, [answered]);

  if (answered) {
    return (
      <>
        <h1 ref={heading} tabIndex={-1}>
          {t(`confirm.${state}.title`)}
        </h1>
        <p role="status">{t(`confirm.${state}.body`)}</p>
        <p>
          <Link href="/">{t('confirm.back')}</Link>
        </p>
      </>
    );
  }
  return (
    <>
      <h1>{t('confirm.title')}</h1>
      <p>{t('promise')}</p>
      <p role="alert">
        {state === 'unavailable'
          ? `${t('confirm.unavailable.title')}. ${t('confirm.unavailable.body')}`
          : ''}
      </p>
      <Button
        variant="primary"
        isPending={state === 'pending'}
        onPress={async () => {
          if (state === 'pending') return;
          setState('pending');
          const answer = await confirmInterest(token);
          if (answer?.result === 'confirmed' && !answer.internal) track('lead_captured', 'confirm');
          setState(answer?.result ?? 'unavailable');
        }}
      >
        {t('confirm.submit')}
      </Button>
      <p role="status" className="sr-only">
        {state === 'pending' ? t('confirm.pending') : ''}
      </p>
      <p>
        <Link href="/">{t('confirm.back')}</Link>
      </p>
    </>
  );
}
