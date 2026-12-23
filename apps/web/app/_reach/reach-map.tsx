'use client';

import { REACHES, type Reach } from '@globetrot/domain';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { WORLD, WORLD_HEIGHT } from '../../lib/projection';
import styles from './reach.module.css';

export interface MapCountry {
  readonly code: string;
  readonly name: string;
  readonly reach: Reach;
  /** What a press on the country (or its name in the list) says. */
  readonly answer: string;
}

/**
 * The world, each country in the colour of its answer. A press on one says its cost and month; the same answers are
 * one choice away in the field below it, and in the page's lists, so nothing needs the map or a colour.
 */
export function ReachMap({
  label,
  countries,
  outlines,
}: {
  label: string;
  countries: readonly MapCountry[];
  outlines: readonly { readonly iso: string; readonly d: string }[];
}) {
  const t = useTranslations('reach');
  const id = useId();
  const [picked, setPicked] = useState('');
  const byCode = new Map(countries.map((country) => [country.code, country]));
  const current = byCode.get(picked);

  return (
    <div className={styles.mapBox}>
      <svg
        className={styles.map}
        viewBox={`0 0 ${WORLD.width} ${WORLD_HEIGHT}`}
        role="img"
        aria-label={label}
        onClick={(event) => {
          const code = (event.target as SVGElement).dataset.code;
          if (code && byCode.has(code)) setPicked(code);
        }}
      >
        {outlines.map(({ iso, d }, index) => (
          <path
            key={iso || index}
            d={d}
            data-code={iso}
            data-reach={byCode.get(iso)?.reach ?? 'none'}
            data-picked={iso !== '' && iso === picked ? '' : undefined}
          />
        ))}
      </svg>
      <ul className={styles.legend}>
        {([...REACHES, 'none'] as const).map((reach) => (
          <li key={reach}>
            <span data-reach={reach} aria-hidden="true" />
            {t(`legend.${reach}`)}
          </li>
        ))}
      </ul>
      <div className={styles.pick}>
        <label htmlFor={`${id}-country`}>{t('pick')}</label>
        <select
          id={`${id}-country`}
          value={picked}
          onChange={(event) => setPicked(event.target.value)}
        >
          <option value="">{t('pickNone')}</option>
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        <p role="status">{current?.answer ?? ''}</p>
      </div>
    </div>
  );
}
