'use client';

import {
  Compass,
  CircleUserRound,
  ListChecks,
  Map,
  Route,
  Wallet,
  LayoutDashboard,
} from 'lucide-react';
import { createElement } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  type NavKey,
  BOTTOM_ITEMS,
  GLOBAL_LINKS,
  isCurrent,
  isTripPage,
  isWorkspacePage,
  TRIP_TABS,
} from './nav-model';

import styles from './shell.module.css';

const navigationIcons: Partial<Record<NavKey, typeof Compass>> = {
  overview: LayoutDashboard,
  board: Map,
  budget: Wallet,
  lists: ListChecks,
  trip: Route,
  discover: Compass,
  profile: CircleUserRound,
};
function NavIcon({ name }: { name: NavKey }) {
  return createElement(navigationIcons[name] ?? Compass, { size: 19, 'aria-hidden': true });
}
/**
 * The current trip's tools as a segmented control: inline in the bar on a wide screen (`inline`), a second
 * sticky row of four equal pills on a phone (`row`, only on trip pages). Inside the trip workspace the sidebar
 * (or its jump bar) is the trip's navigation, so neither shows there.
 */
export function TripTabs({ variant }: { variant: 'inline' | 'row' }) {
  const t = useTranslations('shell.nav');
  const pathname = usePathname();
  if (isWorkspacePage(pathname)) return null;
  if (variant === 'row' && !isTripPage(pathname)) return null;
  return (
    <nav
      aria-label={t('tripLabel')}
      className={variant === 'inline' ? styles.tabsInline : styles.tabsRow}
    >
      {TRIP_TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          className={styles.tab}
          aria-current={isCurrent(tab, pathname) ? 'page' : undefined}
        >
          {t(tab.key)}
          <NavIcon name={tab.key} />
        </Link>
      ))}
    </nav>
  );
}

/** Discover, on the right of the bar, with a blue underline when it is the current area. */
export function GlobalNav() {
  const t = useTranslations('shell');
  const pathname = usePathname();
  return (
    <nav aria-label={t('nav.globalLabel')} className={styles.globalNav}>
      {GLOBAL_LINKS.map((link) => (
        <Link
          key={link.key}
          href={link.href}
          className={styles.globalLink}
          aria-current={isCurrent(link, pathname) ? 'page' : undefined}
        >
          {t(`nav.${link.key}`)}
          <NavIcon name={link.key} />
        </Link>
      ))}
    </nav>
  );
}

/**
 * The phone's bottom bar. It steps aside on the map, where the route sheet takes the bottom of the screen.
 * `data-shell-tabbar` lets the board measure what is left of the viewport.
 */
export function BottomBar({ hasTrip }: { hasTrip: boolean }) {
  const t = useTranslations('shell');
  const pathname = usePathname();
  const items =
    hasTrip && isWorkspacePage(pathname)
      ? BOTTOM_ITEMS.flatMap((item) =>
          item.key === 'trip' ? [item, ...TRIP_TABS.filter((tab) => tab.key === 'board')] : [item],
        )
      : BOTTOM_ITEMS;
  if (pathname === '/app/board' || pathname.startsWith('/app/board/')) return null;
  return (
    <nav aria-label={t('nav.globalLabel')} className={styles.bottomBar} data-shell-tabbar="">
      {items.map((entry) => (
        <Link
          key={entry.key}
          href={entry.href}
          className={styles.bottomLink}
          aria-current={isCurrent(entry, pathname) ? 'page' : undefined}
        >
          <NavIcon name={entry.key} />
          {t(`nav.${entry.key}`)}
        </Link>
      ))}
    </nav>
  );
}
