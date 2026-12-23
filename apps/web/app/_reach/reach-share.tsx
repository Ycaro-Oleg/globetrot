'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { track } from '../../lib/analytics';
import styles from './reach.module.css';

/** Pass the answer on: the phone's share sheet, WhatsApp, the link and the image for stories. */
export function ReachShare({
  text,
  path,
  storyPath,
  asked,
}: {
  text: string;
  /** The page's address with the answers in it, from the site's root. */
  path: string;
  storyPath: string;
  /** The visitor's own answers, not the example: counted once per set of answers. */
  asked: boolean;
}) {
  const t = useTranslations('reach.share');
  const [status, setStatus] = useState('');
  const [origin, setOrigin] = useState('');
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    // Only the browser knows the address it is on and whether it has a share sheet.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === 'function');
  }, []);
  useEffect(() => {
    if (asked) track('reach_shown');
  }, [asked, path]);
  const url = `${origin}${path}`;
  const shared = () => track('reach_shared');

  return (
    <div className={styles.share}>
      {canShare ? (
        <button
          type="button"
          onClick={() => {
            shared();
            navigator.share({ text, url }).catch(() => undefined);
          }}
        >
          {t('send')}
        </button>
      ) : null}
      <a
        href={`https://wa.me/?${new URLSearchParams({ text: `${text} ${url}` })}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={shared}
      >
        WhatsApp
      </a>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            shared();
            setStatus(t('copied'));
          } catch {
            setStatus(t('copyFailed'));
          }
        }}
      >
        {t('copy')}
      </button>
      <a href={storyPath} download="globetrot.png" onClick={shared}>
        {t('story')}
      </a>
      <p className={styles.note}>{t('note')}</p>
      <p className={styles.note} role="status">
        {status}
      </p>
    </div>
  );
}
