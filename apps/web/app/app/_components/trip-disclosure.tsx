'use client';
import { type ReactNode, useEffect, useRef } from 'react';
import styles from './shell.module.css';

export function TripDisclosure({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const panel = root.current;
    if (!panel) return;
    const outside = (e: Event) => {
      if (panel.open && !panel.contains(e.target as Node)) panel.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      if (panel.open && e.key === 'Escape') {
        panel.open = false;
        panel.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return (
    <details
      ref={root}
      className={styles.tripSwitcher}
      onClick={(e) => {
        if ((e.target as Element).closest('a,button')) e.currentTarget.open = false;
      }}
    >
      {children}
    </details>
  );
}
