'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { PipAvatar } from './pip-avatar';
import { openPipDock } from './pip-dock';
import styles from './ask-pip-link.module.css';

export type PipTopic = 'board' | 'days' | 'budget' | 'lists' | 'today';

/**
 * "Ask Pip" from inside a trip tool: opens Pip's mini chat over the screen, with an idea that fits it already
 * written in (nothing is sent until the person presses Ask). Without the chat on the page it goes to Pip's page.
 * Rendered only where the Pip flag is on.
 */
export function AskPipLink({
  topic,
  tone = 'light',
}: {
  topic: PipTopic;
  tone?: 'light' | 'dark';
}) {
  const t = useTranslations('pipPage.askFrom');
  return (
    <Link
      href={`/app/pip?topic=${topic}`}
      className={styles.link}
      data-tone={tone}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        if (openPipDock(topic)) event.preventDefault();
      }}
    >
      <PipAvatar size={22} still />
      <span>{t(topic)}</span>
    </Link>
  );
}
