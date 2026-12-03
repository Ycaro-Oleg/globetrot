'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Logomark } from './logomark';
import { SITE_NAME } from './site';
import styles from './landing-phone.module.css';

/**
 * Turn the internet off and the trip stays: what "offline" means on a website, shown before it is explained. A drawing
 * with an example trip; the real thing is the service worker (ADR-0027).
 */
export function LandingPhone() {
  const t = useTranslations('landing.phone');
  const [offline, setOffline] = useState(false);
  return (
    <div className={styles.demo}>
      <button
        type="button"
        role="switch"
        aria-checked={offline}
        className={styles.switch}
        onClick={() => setOffline((value) => !value)}
      >
        <i aria-hidden="true" />
        {t('airplane')}
      </button>
      <div className={styles.phone} data-offline={offline || undefined}>
        <div className={styles.status} aria-hidden="true">
          <span>9:41</span>
          <span>{offline ? '✈' : '5G'}</span>
        </div>
        <div className={styles.app} aria-hidden="true">
          <Logomark className={styles.mark} />
          <b>{SITE_NAME}</b>
        </div>
        <p className={styles.line} role="status">
          {offline ? t('lineOff') : t('lineOn')}
        </p>
        <div className={styles.trip}>
          <strong>{t('tripTitle')}</strong>
          <ul>
            {([1, 2, 3] as const).map((n) => (
              <li key={n}>{t(`trip${n}`)}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
