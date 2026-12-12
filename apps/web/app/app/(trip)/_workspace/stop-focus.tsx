'use client';
import { LocateFixed } from 'lucide-react';
import { createContext, useContext } from 'react';
import { useTranslations } from 'next-intl';
import styles from './workspace.module.css';

export const StopFocus = createContext<{
  selected: string | null;
  locate: (id: string) => void;
} | null>(null);
export function LocateStop({ id, name }: { id: string; name: string }) {
  const map = useContext(StopFocus);
  const t = useTranslations('workspace');
  if (!map) return null;
  const label = t('locate', { place: name });
  return (
    <button
      type="button"
      className={styles.locate}
      title={label}
      aria-label={label}
      aria-pressed={id === map.selected}
      onClick={() => map.locate(id)}
    >
      <LocateFixed size={19} aria-hidden="true" />
    </button>
  );
}
