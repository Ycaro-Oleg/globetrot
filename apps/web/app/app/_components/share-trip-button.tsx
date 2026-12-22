'use client';

import { useLocale, useTranslations } from 'next-intl';
import { sharedTripUrl } from '../../../lib/share-url';
import { useState, useTransition } from 'react';
import { track } from '../../../lib/analytics';
import { ensureTripShare } from './trip-actions';

/**
 * "Share my trip" at a moment worth showing (a stamp earned): turns the trip's link on if needed, then opens the
 * phone's share sheet, or copies the link where there is none. The trip's page is where it is managed or stopped.
 */
export function ShareTripButton({
  tripId,
  title,
  className,
  watch = false,
  label,
}: {
  tripId: string;
  title: string;
  className?: string | undefined;
  /** The link opens the trip's trailer at once. */
  watch?: boolean;
  /** Its own words; "Share my trip" when left out. */
  label?: string | undefined;
}) {
  const t = useTranslations('tripHub.share');
  const locale = useLocale();
  const [status, setStatus] = useState('');
  const [pending, startTransition] = useTransition();

  const share = () =>
    startTransition(async () => {
      const slug = await ensureTripShare(tripId);
      if (!slug) return setStatus(t('error'));
      const url = sharedTripUrl(window.location.origin, slug, locale, watch);
      track('trip_shared');
      if (typeof navigator.share === 'function') {
        await navigator
          .share({ title, text: t('postText', { title }), url })
          .catch(() => undefined);
        return;
      }
      try {
        await navigator.clipboard.writeText(url);
        setStatus(t('copied'));
      } catch {
        setStatus(url);
      }
    });

  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={share}>
        {label ?? t('shareMoment')}
      </button>
      <span role="status" aria-live="polite" style={{ fontSize: 14 }}>
        {status}
      </span>
    </>
  );
}
