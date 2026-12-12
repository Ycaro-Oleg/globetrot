'use client';

import dynamic from 'next/dynamic';
import { Map } from 'lucide-react';
import { StopFocus } from './stop-focus';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { RouteStop } from '../../board/board-route';
import { TRIP_HOME } from '../../_components/nav-model';
import { MapSplitHandle, useDocumentFolded, useMapShare } from './map-split';
import { SidebarDrawer, useDrawer } from './sidebar-drawer';
import { useSections } from './sections-state';
import { ExpandMapLink, TripJumpBar, TripSidebar, type WorkspaceDay } from './trip-sidebar';
import styles from './workspace.module.css';

/** The map and MapLibre load only on a screen wide enough to show them beside the document. */
const TripMapPane = dynamic(() => import('./trip-map-pane').then((module) => module.TripMapPane), {
  ssr: false,
  loading: () => <MapPlaceholder />,
});

function MapPlaceholder() {
  const t = useTranslations('mapBoard');
  return (
    <div role="status" className={`${styles.mapPane} ${styles.loadingMap}`}>
      {t('mapLoading')}
    </div>
  );
}
const WIDE = '(min-width: 1100px)';

/** Whether the screen is wide enough for the map beside the document; false until the browser says so. */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    if (!query) return;
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

/**
 * The day heading nearest the top of the screen in the trip's document (`id="day-N"`, from the itinerary), so the
 * sidebar can mark it and the map can follow it.
 */
function useActiveDay(enabled: boolean): number | null {
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined') return;
    const headings = Array.from(document.querySelectorAll<HTMLElement>('[id^="day-"]')).filter(
      (element) => /^day-\d+$/.test(element.id),
    );
    if (headings.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(Number(visible.target.id.slice(4)));
      },
      // A band across the upper part of the screen: the day whose heading is in it is the one being read.
      { rootMargin: '-15% 0px -60% 0px' },
    );
    headings.forEach((heading) => observer.observe(heading));
    return () => observer.disconnect();
  }, [enabled]);
  return active;
}

/**
 * The trip workspace: the trip's sections on the left (a drawer that folds away and resizes), the page in the middle (the trip's document, the budget or
 * the checklists) and, from 1100 px, the map on the right. Below 1100 the map is a button that opens the full
 * map; below 720 the sidebar becomes a row of sections.
 */
export function TripWorkspace({
  trip,
  days,
  stops,
  children,
}: {
  trip: { readonly id: string; readonly title: string } | null;
  days: readonly WorkspaceDay[];
  stops: readonly RouteStop[];
  children: ReactNode;
}) {
  const t = useTranslations('workspace');
  const pathname = usePathname();
  const router = useRouter();
  const wide = useWide();
  const onHome = pathname === TRIP_HOME;
  const activeDay = useActiveDay(onHome);
  const [selected, setSelected] = useState<string | null>(null);
  const [request, setRequest] = useState<{ id: string } | null>(null);
  const [drawer, setDrawer] = useDrawer();
  const [sections, setSection] = useSections();
  const [mapShare, setMapShare] = useMapShare();
  const [documentFolded, setDocumentFolded] = useDocumentFolded();
  const withMap = wide && Boolean(trip);
  // Beside the map the drawer's one arrow shows the map alone: the drawer folds to its rail and the page folds
  // away with it, and the same arrow brings both back. The page is only away while the drawer is folded too.
  const folded = withMap && documentFolded && !drawer.open;
  const contentId = useId();
  const mapId = useId();
  const focusStopId = days.find((day) => day.index === activeDay)?.stopId ?? null;

  // Going to a section (the sidebar, a day's link) while the page is folded away brings the page back: that is
  // what the person asked to see.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (documentFolded) setDocumentFolded(false);
  }, [pathname, documentFolded, setDocumentFolded]);
  useEffect(() => {
    if (!documentFolded) return;
    const unfold = () => setDocumentFolded(false);
    window.addEventListener('hashchange', unfold);
    return () => window.removeEventListener('hashchange', unfold);
  }, [documentFolded, setDocumentFolded]);

  /** A pin was chosen: show that stop in the document's places. */
  const select = (stopId: string) => {
    setSelected(stopId);
    if (documentFolded) setDocumentFolded(false);
    const target = document.getElementById(`stop-${stopId}`);
    if (onHome && target) {
      target.scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
    } else {
      router.push(`${TRIP_HOME}#stop-${stopId}`);
    }
  };

  return (
    <div
      className={styles.workspace}
      // Every rule it drives lives in a `min-width: 1100px` query, so the server's first paint already has the
      // columns the map will stand in: with the attribute waiting for the script (`wide`), the document started at
      // the full width and then shrank, and everything in it shifted when the page loaded.
      data-workspace-map={trip ? '' : undefined}
      data-document-folded={folded ? '' : undefined}
      // The drawer's width drives the first column; folded, it is a thin rail with the button to open it. The
      // document and the map share the rest by the map's share, which the edge between them drags.
      style={
        {
          '--sidebar-width': drawer.open ? `${drawer.width}px` : '56px',
          '--content-fr': `${Math.round((1 - mapShare) * 100)}fr`,
          '--map-fr': `${Math.round(mapShare * 100)}fr`,
        } as CSSProperties
      }
    >
      <SidebarDrawer
        state={drawer}
        onChange={setDrawer}
        footer={<ExpandMapLink />}
        toggle={
          withMap
            ? {
                hide: t('mapOnly'),
                show: t('panelsShow'),
                controls: contentId,
                onToggle: () => {
                  const open = !drawer.open;
                  setDrawer({ ...drawer, open });
                  setDocumentFolded(!open);
                },
              }
            : undefined
        }
      >
        <TripSidebar
          tripTitle={trip?.title ?? null}
          days={days}
          pathname={pathname}
          activeDay={activeDay}
          itineraryOpen={sections.itinerary}
          onItineraryOpen={(open) => setSection('itinerary', open)}
        />
      </SidebarDrawer>
      <div id={contentId} className={styles.content}>
        <TripJumpBar pathname={pathname} />
        <StopFocus.Provider
          value={
            withMap
              ? {
                  selected,
                  locate(id) {
                    setSelected(id);
                    setRequest({ id });
                  },
                }
              : null
          }
        >
          {children}
        </StopFocus.Provider>
      </div>
      {wide && trip ? (
        <TripMapPane
          id={mapId}
          handle={
            // The map alone has no page to share the room with.
            folded ? null : (
              <MapSplitHandle
                share={mapShare}
                onChange={setMapShare}
                contentId={contentId}
                mapId={mapId}
              />
            )
          }
          stops={stops}
          focusStopId={focusStopId}
          request={request}
          selectedId={selected}
          onSelect={select}
        />
      ) : trip ? (
        <MapPlaceholder />
      ) : null}
      {!wide && trip ? (
        <Link href="/app/board" className={styles.mapButton}>
          <Map size={18} aria-hidden="true" /> {t('openMap')}
        </Link>
      ) : null}
    </div>
  );
}
