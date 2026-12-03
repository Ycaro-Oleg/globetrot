'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { clearOfflineCopies } from '../../../lib/offline';
import { saveOnLeave, saveTripCopy, setCopyState } from '../../../lib/phone-copy';
import styles from './shell.module.css';

/**
 * Offline reading of the current trip (ADR-0027). When it is allowed, a service worker keeps the last version of
 * the trip's screens and saves all of them: on opening, when the current trip changes and when the person leaves the
 * page. When it is not, nothing is kept. Without a connection, a line
 * says the screen is the last saved version.
 */
export function OfflineSupport({ enabled, tripId }: { enabled: boolean; tripId: string | null }) {
  const t = useTranslations('shell.offline');
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      setCopyState(enabled ? 'unsupported' : 'off');
      return;
    }
    // In development the code's file names do not change with their content, so a kept copy would hide every
    // change (a page kept its old styles): no worker there, and one left from before is removed.
    if (process.env.NODE_ENV !== 'production') {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((worker) => worker.unregister())))
        .catch(() => {});
      void clearOfflineCopies();
      setCopyState(enabled ? 'unsupported' : 'off');
      return;
    }
    if (!enabled) {
      setCopyState('off');
      void clearOfflineCopies();
      return;
    }
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(() => saveTripCopy())
      .catch(() => setCopyState('failed'));
    document.addEventListener('visibilitychange', saveOnLeave);
    return () => document.removeEventListener('visibilitychange', saveOnLeave);
  }, [enabled, tripId]);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  if (!offline) return null;
  return (
    <p className={styles.offline} role="status">
      {enabled ? t('reading') : t('noCopy')}
    </p>
  );
}
