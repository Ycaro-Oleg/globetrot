'use client';

import { useEffect, useState } from 'react';
import styles from './landing.module.css';
import { TrackedLink } from './tracked-link';

/**
 * On a phone, once the planner has scrolled away, a slim bar keeps "Start planning" one thumb away. It steps aside
 * again at the closing call to action so two buttons never say the same thing on one screen.
 */
export function StickyCta({ label, note }: { label: string; note: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const planner = document.getElementById('how');
    const close = document.getElementById('start');
    if (!planner || !close || typeof IntersectionObserver === 'undefined') return;
    const seen = { planner: true, close: false };
    const update = () =>
      setShown(!seen.planner && !seen.close && planner.getBoundingClientRect().bottom <= 0);
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === planner) seen.planner = entry.isIntersecting;
        if (entry.target === close) seen.close = entry.isIntersecting;
      }
      update();
    });
    observer.observe(planner);
    observer.observe(close);
    return () => observer.disconnect();
  }, []);
  return (
    <div className={styles.sticky} data-shown={shown || undefined} aria-hidden={!shown}>
      <span>{note}</span>
      <TrackedLink
        href="#planner"
        className={styles.cta}
        tabIndex={shown ? 0 : -1}
        event="cta_click"
      >
        {label} <span aria-hidden="true">→</span>
      </TrackedLink>
    </div>
  );
}
