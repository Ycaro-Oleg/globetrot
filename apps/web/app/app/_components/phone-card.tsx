'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import {
  askInstall,
  canInstall,
  copyState,
  saveTripCopy,
  subscribePhoneCopy,
  type CopyState,
} from '../../../lib/phone-copy';
import styles from './phone-card.module.css';

type Device = 'icon' | 'inApp' | 'iphone' | 'android' | 'computer';

/** Where the page is open, for the steps that fit it. Guessed from the browser; the steps are only instructions. */
export function deviceOf(userAgent: string, touchPoints: number, standalone: boolean): Device {
  if (standalone) return 'icon';
  if (/Instagram|FBAN|FBAV|Line\//.test(userAgent)) return 'inApp';
  // An iPad says it is a Mac; only its screen takes touches.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) {
    return 'iphone';
  }
  return /Android/.test(userAgent) ? 'android' : 'computer';
}

const currentDevice = (): Device =>
  deviceOf(
    navigator.userAgent,
    navigator.maxTouchPoints,
    window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as { standalone?: boolean }).standalone === true,
  );
const onServer = () => null;

/**
 * "This trip on your phone" (ADR-0027): whether the trip is saved on this device and, opened, how to put the icon on
 * the home screen here, on this kind of phone. Someone without offline reading sees what it is and where it comes from.
 */
export function PhoneCard() {
  const t = useTranslations('shell.phone');
  const device = useSyncExternalStore<Device | null>(subscribePhoneCopy, currentDevice, onServer);
  const copy = useSyncExternalStore<CopyState | null>(subscribePhoneCopy, copyState, onServer);
  const install = useSyncExternalStore(subscribePhoneCopy, canInstall, () => false);
  if (!device || !copy) return null;
  const allowed = copy !== 'off';

  return (
    <details className={styles.card}>
      <summary>
        <span className={styles.phone} aria-hidden="true" />
        <span>
          <strong>{t('title')}</strong>
          <small data-state={copy} role="status">
            {t(`state.${copy}`)}
          </small>
        </span>
        <span className={styles.more} aria-hidden="true">
          +
        </span>
      </summary>
      <div className={styles.body}>
        {!allowed ? (
          <>
            <p>{t('offBody')}</p>
            <Link href="/app/pass">{t('offLink')}</Link>
          </>
        ) : (
          <>
            {install ? (
              <button type="button" onClick={() => void askInstall()}>
                {t('install')}
              </button>
            ) : (
              <ol>
                {([1, 2, 3] as const).map((n) => (
                  <li key={n}>{t(`steps.${device}.s${n}`)}</li>
                ))}
              </ol>
            )}
            <p>{t('limits')}</p>
            {copy === 'saved' || copy === 'failed' ? (
              <button type="button" data-quiet onClick={() => void saveTripCopy()}>
                {t('again')}
              </button>
            ) : null}
          </>
        )}
      </div>
    </details>
  );
}
