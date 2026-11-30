'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { pipContext } from '../pip/actions';
import type { PipContextData } from '../pip/context';
import { PipView } from '../pip/pip-view';
import { PipAvatar } from './pip-avatar';
import styles from './pip-dock.module.css';

/** The event that opens the mini chat from anywhere ("Ask Pip" inside a tool), with an idea for the box. */
export const PIP_OPEN_EVENT = 'globetrot:pip-open';
export type PipIdea = 'slower' | 'places' | 'packing' | 'costs';
const TOPIC_IDEAS: Record<string, PipIdea> = {
  board: 'slower',
  days: 'places',
  budget: 'costs',
  lists: 'packing',
};

/** Opens Pip's mini chat with an idea for the screen; false when no chat is on the page (then follow the link). */
export function openPipDock(topic?: string): boolean {
  if (typeof document === 'undefined' || !document.documentElement.hasAttribute('data-pip-dock')) {
    return false;
  }
  window.dispatchEvent(new CustomEvent(PIP_OPEN_EVENT, { detail: { topic } }));
  return true;
}

/**
 * Pip as a mini chat over the map and every trip screen (owner's request, December 2026): the button opens a panel
 * in the corner with the current trip's context; ask, tick the changes, apply, and the map and itinerary behind
 * update at once. Nothing leaves the screen. Pip's own page stays for the full history.
 */
export function PipDock() {
  const t = useTranslations('shell.pip');
  const pathname = usePathname();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [idea, setIdea] = useState<PipIdea | null>(null);
  const [data, setData] = useState<PipContextData | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await pipContext());
    } catch {
      setFailed(true);
    }
  }, []);

  const show = useCallback(
    (nextIdea: PipIdea | null) => {
      setIdea(nextIdea);
      setRound((value) => value + 1);
      setOpen(true);
      void load();
    },
    [load],
  );

  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);

  // "Ask Pip" links elsewhere open this chat instead of leaving the screen.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-pip-dock', '');
    const onOpen = (event: Event) => {
      const topic = (event as CustomEvent<{ topic?: string }>).detail?.topic;
      show(topic ? (TOPIC_IDEAS[topic] ?? null) : null);
    };
    window.addEventListener(PIP_OPEN_EVENT, onOpen);
    return () => {
      root.removeAttribute('data-pip-dock');
      window.removeEventListener(PIP_OPEN_EVENT, onOpen);
    };
  }, [show]);

  // Opening moves the focus into the chat; Escape closes it.
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  // Pip's own page is the full version: no chat on top of it. On the full map the route panel's "Ask Pip" opens
  // the chat, so the floating button steps aside there.
  if (pathname.startsWith('/app/pip')) return null;
  const onBoard = pathname.startsWith('/app/board');

  return (
    <>
      {open ? (
        <div
          ref={panel}
          id={panelId}
          className={styles.panel}
          role="dialog"
          aria-modal="false"
          aria-label={t('chat')}
          tabIndex={-1}
        >
          <button type="button" className={styles.close} onClick={close} aria-label={t('close')}>
            <span aria-hidden="true">×</span>
          </button>
          <div className={styles.body}>
            {data ? (
              <PipView
                key={`${data.trip?.id ?? 'none'}-${round}`}
                variant="dock"
                trip={data.trip}
                stops={data.stops}
                initial={data.proposals}
                idea={idea}
                credits={data.credits}
              />
            ) : failed ? (
              <p className={styles.message} role="alert">
                {t('failed')}{' '}
                <button type="button" className={styles.retry} onClick={() => void load()}>
                  {t('retry')}
                </button>
              </p>
            ) : (
              <p className={styles.message} role="status">
                {t('loading')}
              </p>
            )}
          </div>
        </div>
      ) : null}
      {onBoard && !open ? null : (
        <button
          ref={button}
          type="button"
          className={styles.fab}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => (open ? close() : show(null))}
        >
          <PipAvatar size={34} still />
          <span>{open ? t('close') : t('ask')}</span>
        </button>
      )}
    </>
  );
}
