'use client';

import type { SupportedLocale } from '@globetrot/i18n';
import { Clapperboard, Download, Share2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { track } from '../../lib/analytics';
import { SITE_NAME } from '../site';
import { buildScenes } from './film';
import styles from './save-video.module.css';
import type { MapInk } from './trailer-map';
import type { StopPhotos } from './trailer-player';
import { vehicleOf } from './vehicles';
import { makeVideo, NoEncoderError, videoName } from './video';
import { creditOf, forPosting, wordsOf, type Trailer } from './words';

/** "Save the video": the trailer as a vertical file for stories, Reels and WhatsApp, made on the person's device. */
export function SaveVideo({
  trailer,
  photos,
  ink,
  still,
  className,
}: {
  trailer: Trailer;
  /** The stops' photos: the video waits for them. */
  photos: () => Promise<StopPhotos>;
  /** The colours of the film on screen. */
  ink: () => MapInk | undefined;
  /** Whether the person asked for less motion. */
  still: () => boolean;
  className?: string | undefined;
}) {
  const t = useTranslations('trailer.video');
  const [colours, setColours] = useState<MapInk | null>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => setColours(ink() ?? null)}>
        <Clapperboard size={18} aria-hidden="true" />
        {t('save')}
      </button>
      {colours ? (
        <ModalOverlay
          isOpen
          onOpenChange={(open) => !open && setColours(null)}
          className={styles.overlay!}
        >
          <Modal className={styles.modal!}>
            <Dialog className={styles.dialog!}>
              <Maker
                trailer={trailer}
                photos={photos}
                ink={colours}
                still={still()}
                onClose={() => setColours(null)}
              />
            </Dialog>
          </Modal>
        </ModalOverlay>
      ) : null}
    </>
  );
}

type State =
  | { readonly step: 'making' }
  | { readonly step: 'ready'; readonly file: File; readonly url: string; readonly share: boolean }
  | { readonly step: 'failed' | 'unsupported' };

function Maker({
  trailer,
  photos,
  ink,
  still,
  onClose,
}: {
  trailer: Trailer;
  /** The stops' photos: the video waits for them. */
  photos: () => Promise<StopPhotos>;
  ink: MapInk;
  still: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('trailer.video');
  const film = useTranslations('trailer');
  const credits = useTranslations('workspace');
  const locale = useLocale() as SupportedLocale;
  const [state, setState] = useState<State>({ step: 'making' });
  const [attempt, setAttempt] = useState(0);
  const [percent, setPercent] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const icons = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const { stops } = trailer;
  const vehicles = useMemo(
    () => stops.slice(1).map((stop, index) => vehicleOf(stops[index], stop)),
    [stops],
  );

  // Made once per opening (and again on "Try again"): what is on the page by then is what goes in.
  useEffect(() => {
    const board = canvas.current;
    if (!board) return;
    const stop = new AbortController();
    let url: string | null = null;
    // The phone's screen stays on meanwhile, where the browser lets it.
    const awake = navigator.wakeLock?.request('screen').catch(() => null);
    const told = forPosting(trailer);
    makeVideo({
      canvas: board,
      stops,
      words: buildScenes(stops).map((scene) => wordsOf(scene, told, film, locale)),
      invite: t('invite', { site: window.location.host.replace(/^www\./, '') }),
      name: SITE_NAME,
      photos: () => photos().catch(() => []),
      credit: (photo) => creditOf(photo, credits),
      icons: vehicles.map(
        (_, index) => icons.current?.children[index]?.querySelector('svg') ?? null,
      ),
      ink,
      signal: stop.signal,
      onProgress: (share) => setPercent(Math.floor(share * 100)),
    })
      .then(
        (blob) => {
          if (stop.signal.aborted) return;
          const file = new File([blob], videoName(trailer.title), { type: blob.type });
          url = URL.createObjectURL(file);
          track('trailer_video_made');
          setState({
            step: 'ready',
            file,
            url,
            share: navigator.canShare?.({ files: [file] }) === true,
          });
        },
        (error: unknown) => {
          if (stop.signal.aborted) return;
          setState({ step: error instanceof NoEncoderError ? 'unsupported' : 'failed' });
        },
      )
      .finally(() => void awake?.then((lock) => lock?.release()).catch(() => undefined));
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // The button that was there is gone: the focus goes to what comes next.
  useEffect(() => {
    if (state.step !== 'making') primary.current?.focus();
  }, [state.step]);

  const download = (url: string, name: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    track('trailer_video_sent');
  };
  const share = async ({ file, url }: { file: File; url: string }) => {
    try {
      // Only the file: some apps drop the video when a text comes along.
      await navigator.share({ files: [file] });
      track('trailer_video_sent');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      download(url, file.name);
    }
  };

  return (
    <div
      className={styles.maker}
      data-bare={state.step === 'making' ? still : state.step !== 'ready'}
    >
      <div className={styles.screen}>
        <canvas
          ref={canvas}
          className={styles.picture}
          hidden={state.step !== 'making'}
          aria-hidden="true"
        />
        {state.step === 'ready' ? (
          <video
            className={styles.picture}
            src={state.url}
            controls
            muted
            loop
            playsInline
            autoPlay={!still}
            aria-label={t('preview', { title: trailer.title })}
          />
        ) : null}
      </div>
      <div className={styles.side}>
        <Heading slot="title" className={styles.title!}>
          {t('title')}
        </Heading>
        {state.step === 'making' ? (
          <>
            <div
              className={styles.progress}
              role="progressbar"
              aria-label={t('making')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span style={{ transform: `scaleX(${percent / 100})` }} />
            </div>
            <p aria-hidden="true">{t('progress', { percent })}</p>
            <p>{t('keepOpen')}</p>
          </>
        ) : null}
        <div role="status" className={styles.status}>
          {state.step === 'ready' ? (
            <>
              <p>{t('ready')}</p>
              {trailer.startDate ? <p>{t('private')}</p> : null}
            </>
          ) : null}
          {state.step === 'failed' ? <p>{t('failed')}</p> : null}
          {state.step === 'unsupported' ? <p>{t('unsupported')}</p> : null}
        </div>
        <div className={styles.actions}>
          {state.step === 'ready' ? (
            <>
              {state.share ? (
                <button
                  ref={primary}
                  type="button"
                  className={styles.primary}
                  onClick={() => void share(state)}
                >
                  <Share2 size={18} aria-hidden="true" />
                  {t('share')}
                </button>
              ) : null}
              <button
                ref={state.share ? undefined : primary}
                type="button"
                className={state.share ? styles.secondary : styles.primary}
                onClick={() => download(state.url, state.file.name)}
              >
                <Download size={18} aria-hidden="true" />
                {t('download')}
              </button>
            </>
          ) : null}
          {state.step === 'failed' ? (
            <button
              ref={primary}
              type="button"
              className={styles.primary}
              onClick={() => {
                setPercent(0);
                setState({ step: 'making' });
                setAttempt((current) => current + 1);
              }}
            >
              {t('retry')}
            </button>
          ) : null}
          {state.step === 'making' ? (
            <button type="button" className={styles.secondary} onClick={onClose}>
              {t('cancel')}
            </button>
          ) : null}
        </div>
      </div>
      <button
        ref={state.step === 'unsupported' ? primary : undefined}
        type="button"
        className={styles.close}
        onClick={onClose}
        aria-label={film('close')}
      >
        <X size={22} aria-hidden="true" />
      </button>
      <div ref={icons} hidden>
        {vehicles.map((Vehicle, index) => (
          <span key={index}>
            {Vehicle ? <Vehicle size={96} color="#ffffff" strokeWidth={1.8} /> : null}
          </span>
        ))}
      </div>
    </div>
  );
}
