'use client';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import styles from './discover.module.css';

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Keep the forms mounted: filtering never loses days or preferences. */
export function DestinationGrid({
  entries,
}: {
  entries: readonly { id: string; terms: string; content: ReactNode }[];
}) {
  const t = useTranslations('discoverPage');
  const [query, setQuery] = useState('');
  const terms = normalize(query).split(/\s+/);
  const matches = entries.filter((entry) =>
    terms.every((term) => normalize(entry.terms).includes(term)),
  );
  return (
    <>
      <label className={styles.search}>
        <Search size={20} aria-hidden="true" />
        <input
          type="search"
          aria-label={t('search')}
          placeholder={t('search')}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>
      <p role="status" className={matches.length ? 'sr-only' : styles.note}>
        {t('results', { count: matches.length })}
      </p>
      <ul className={styles.cards}>
        {entries.map((entry) => (
          <li key={entry.id} hidden={!matches.includes(entry)} className={styles.card}>
            {entry.content}
          </li>
        ))}
      </ul>
    </>
  );
}
