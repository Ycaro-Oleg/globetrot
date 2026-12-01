'use client';

import { LEG_MODES, type LegMode } from '@globetrot/domain';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  CONNECTION_LABEL_MAX_LENGTH,
  DRAWN_CONNECTION_KINDS,
  sameConnection,
  type BoardConnection,
  type DrawnConnectionKind,
} from './board-connections';
import type { RouteStop } from './board-route';
import { LegIcon } from './leg-icon';
import styles from './world-map.module.css';

type Draft = { to: string; kind: DrawnConnectionKind; mode: LegMode | ''; label: string };

/**
 * A stop's connections in the route panel (ADR-0041): each one in words with Edit and Remove, and a form to draw a
 * new one to another stop. Everything the map's lines show is here, by keyboard and screen reader.
 */
export function ConnectionsBlock({
  stop,
  stops,
  connections,
  onAdd,
  onUpdate,
  onRemove,
}: {
  /** The stop open in the panel. */
  stop: RouteStop;
  /** The route, for the other end and the names. */
  stops: readonly RouteStop[];
  /** Every connection the board holds; those of this stop are listed. */
  connections: readonly BoardConnection[];
  onAdd: (connection: BoardConnection) => void;
  /** `index` is the connection's place in `connections`. */
  onUpdate: (index: number, connection: BoardConnection) => void;
  onRemove: (index: number) => void;
}) {
  const t = useTranslations('mapBoard');
  const id = useId();
  const others = stops.filter((candidate) => candidate.id !== stop.id);
  const nameOf = (stopId: string) => stops.find((candidate) => candidate.id === stopId)?.name ?? '';
  const onRoute = new Set(stops.map((candidate) => candidate.id));
  const mine = connections
    .map((connection, index) => ({ connection, index }))
    .filter(
      ({ connection }) =>
        (connection.from === stop.id || connection.to === stop.id) &&
        onRoute.has(connection.from) &&
        onRoute.has(connection.to) &&
        connection.from !== connection.to,
    );

  /** The form: closed, a new connection, or the connection at `index` being edited. */
  const [editing, setEditing] = useState<'new' | number | null>(null);
  const [draft, setDraft] = useState<Draft>({ to: '', kind: 'alternate', mode: '', label: '' });
  const [error, setError] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const firstField = useRef<HTMLSelectElement>(null);
  const editButtons = useRef(new Map<number, HTMLButtonElement>());
  /** Where focus goes back after the form closes. */
  const returnTo = useRef<number | 'add' | null>(null);

  // The panel keys this block by its stop, so another stop opens with the form closed.
  useEffect(() => {
    if (editing !== null) firstField.current?.focus();
  }, [editing]);
  useEffect(() => {
    if (editing !== null || returnTo.current === null) return;
    const target =
      returnTo.current === 'add' ? addButton.current : editButtons.current.get(returnTo.current);
    returnTo.current = null;
    (target ?? addButton.current)?.focus();
  }, [editing]);

  const kindName = (kind: DrawnConnectionKind) => t(`connections.kinds.${kind}`);
  const close = (focus: number | 'add') => {
    returnTo.current = focus;
    setEditing(null);
    setError(null);
  };
  const openNew = () => {
    setDraft({ to: others[0]?.id ?? '', kind: 'alternate', mode: '', label: '' });
    setError(null);
    setEditing('new');
  };
  const openEdit = (index: number) => {
    const connection = connections[index]!;
    // Edited from either end: the other stop is the one the form names.
    setDraft({
      to: connection.from === stop.id ? connection.to : connection.from,
      kind: connection.kind,
      mode: connection.mode ?? '',
      label: connection.label,
    });
    setError(null);
    setEditing(index);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.to || editing === null) return;
    const current = typeof editing === 'number' ? connections[editing] : undefined;
    // An edited connection keeps its direction; a new one leads from this stop.
    const reversed = current !== undefined && current.to === stop.id;
    const next: BoardConnection = {
      kind: draft.kind,
      from: reversed ? draft.to : stop.id,
      to: reversed ? stop.id : draft.to,
      mode: draft.mode || null,
      label: draft.label.trim().slice(0, CONNECTION_LABEL_MAX_LENGTH),
    };
    if (connections.some((other, index) => index !== editing && sameConnection(other, next))) {
      setError(t('connections.duplicate'));
      return;
    }
    if (typeof editing === 'number') {
      onUpdate(editing, next);
      close(editing);
    } else {
      onAdd(next);
      close('add');
    }
  };

  const formTitle =
    editing === 'new'
      ? t('connections.formTitle', { place: stop.name })
      : t('connections.formEditTitle', { place: stop.name });

  return (
    <section className={styles.block} aria-labelledby={`${id}-title`}>
      <div className={styles.blockHead}>
        <h3 id={`${id}-title`} className={styles.kicker}>
          {t('connections.title')}
        </h3>
      </div>
      <small className={styles.muted}>{t('connections.help')}</small>
      {mine.length ? (
        <ul className={styles.connectionList}>
          {mine.map(({ connection, index }) => {
            const outgoing = connection.from === stop.id;
            const other = nameOf(outgoing ? connection.to : connection.from);
            const words = {
              kind: kindName(connection.kind),
              from: nameOf(connection.from),
              to: nameOf(connection.to),
            };
            return (
              <li
                key={`${index}:${connection.from}:${connection.to}`}
                className={styles.connectionItem}
              >
                <span className={styles.connectionText}>
                  <span className={styles.connectionKind} data-kind={connection.kind}>
                    {kindName(connection.kind)}
                  </span>
                  <strong>
                    {outgoing
                      ? t('connections.toPlace', { place: other })
                      : t('connections.fromPlace', { place: other })}
                  </strong>
                  {connection.mode || connection.label ? (
                    <small>
                      {connection.mode ? (
                        <>
                          <LegIcon mode={connection.mode} /> {t(`legModes.${connection.mode}`)}
                        </>
                      ) : null}
                      {connection.mode && connection.label ? ' · ' : null}
                      {connection.label ? `“${connection.label}”` : null}
                    </small>
                  ) : null}
                </span>
                <span className={styles.connectionActions}>
                  <button
                    type="button"
                    ref={(element) => {
                      if (element) editButtons.current.set(index, element);
                      else editButtons.current.delete(index);
                    }}
                    aria-label={t('connections.editAria', words)}
                    onClick={() => openEdit(index)}
                  >
                    {t('connections.edit')}
                  </button>
                  <button
                    type="button"
                    aria-label={t('connections.removeAria', words)}
                    onClick={() => {
                      onRemove(index);
                      // The row goes away: focus waits on "Connect to another stop".
                      addButton.current?.focus();
                    }}
                  >
                    {t('connections.remove')}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : editing === null ? (
        <small className={styles.muted}>{t('connections.empty')}</small>
      ) : null}

      {editing !== null ? (
        <form
          className={styles.connectionForm}
          aria-labelledby={`${id}-form`}
          onSubmit={submit}
          onKeyDown={(event) => {
            // Escape closes the form, not the stop.
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            close(typeof editing === 'number' ? editing : 'add');
          }}
        >
          <strong id={`${id}-form`}>{formTitle}</strong>
          {/* Each label sits beside its field, not round it: a field inside its label would add its value to its
              name ("Connect to Kyoto"). */}
          <div className={styles.connectionField}>
            <label htmlFor={`${id}-to`}>{t('connections.to')}</label>
            <select
              id={`${id}-to`}
              ref={firstField}
              className={styles.select}
              value={draft.to}
              onChange={(event) => setDraft({ ...draft, to: event.target.value })}
            >
              {others.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
            </select>
          </div>
          <fieldset className={styles.connectionKinds}>
            <legend>{t('connections.kind')}</legend>
            {DRAWN_CONNECTION_KINDS.map((kind) => (
              <label key={kind}>
                <input
                  type="radio"
                  name={`${id}-kind`}
                  value={kind}
                  checked={draft.kind === kind}
                  onChange={() => setDraft({ ...draft, kind })}
                  // Named by the kind alone; what it means is its description.
                  aria-labelledby={`${id}-kind-${kind}-name`}
                  aria-describedby={`${id}-kind-${kind}-help`}
                />
                <span>
                  <strong id={`${id}-kind-${kind}-name`}>{kindName(kind)}</strong>
                  <small id={`${id}-kind-${kind}-help`}>{t(`connections.kindHelp.${kind}`)}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <div className={styles.connectionField}>
            <label htmlFor={`${id}-mode`}>{t('connections.mode')}</label>
            <select
              id={`${id}-mode`}
              className={styles.select}
              value={draft.mode}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  mode: (LEG_MODES as readonly string[]).includes(event.target.value)
                    ? (event.target.value as LegMode)
                    : '',
                })
              }
            >
              <option value="">{t('connections.modeNone')}</option>
              {LEG_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {t(`legModes.${mode}`)}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.connectionField}>
            <label htmlFor={`${id}-label`}>{t('connections.label')}</label>
            <input
              id={`${id}-label`}
              className={styles.connectionInput}
              type="text"
              value={draft.label}
              maxLength={CONNECTION_LABEL_MAX_LENGTH}
              placeholder={t('connections.labelPlaceholder')}
              onChange={(event) => setDraft({ ...draft, label: event.target.value })}
            />
          </div>
          {error ? (
            <p className={styles.connectionError} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.connectionButtons}>
            <button type="submit" className={styles.connectionSave}>
              {t('connections.save')}
            </button>
            <button
              type="button"
              className={styles.connectionCancel}
              onClick={() => close(typeof editing === 'number' ? editing : 'add')}
            >
              {t('connections.cancel')}
            </button>
          </div>
        </form>
      ) : null}

      {editing === null ? (
        others.length ? (
          <button type="button" ref={addButton} className={styles.connectionAdd} onClick={openNew}>
            {t('connections.add')}
          </button>
        ) : (
          <small className={styles.muted}>{t('connections.needTwo')}</small>
        )
      ) : null}
    </section>
  );
}

/**
 * Every connection on the route, under the stops, in words: a click opens the stop it starts from, where it can be
 * edited or removed.
 */
export function ConnectionsSummary({
  stops,
  connections,
  onOpen,
}: {
  stops: readonly RouteStop[];
  /** The live connections (both stops on the route). */
  connections: readonly BoardConnection[];
  onOpen: (stopId: string) => void;
}) {
  const t = useTranslations('mapBoard');
  const id = useId();
  if (!connections.length) return null;
  const nameOf = (stopId: string) => stops.find((candidate) => candidate.id === stopId)?.name ?? '';
  return (
    <section className={styles.block} aria-labelledby={`${id}-title`}>
      <div className={styles.blockHead}>
        <h2 id={`${id}-title`} className={styles.kicker}>
          {t('connections.title')}
        </h2>
        <small>{t('connections.count', { count: connections.length })}</small>
      </div>
      <ul className={styles.connectionList}>
        {connections.map((connection, index) => {
          const words = {
            kind: t(`connections.kinds.${connection.kind}`),
            from: nameOf(connection.from),
            to: nameOf(connection.to),
          };
          return (
            <li key={`${index}:${connection.from}:${connection.to}`}>
              <button
                type="button"
                className={styles.connectionRow}
                aria-label={t('connections.openAria', words)}
                onClick={() => onOpen(connection.from)}
              >
                <span className={styles.connectionKind} data-kind={connection.kind}>
                  {words.kind}
                </span>
                <strong>{t('connections.between', words)}</strong>
                {connection.label ? <small>“{connection.label}”</small> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
