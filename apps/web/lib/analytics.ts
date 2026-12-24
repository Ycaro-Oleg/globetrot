/**
 * Measurement (ADR-0018, ADR-0021). Off unless configured at build time:
 * - `NEXT_PUBLIC_PLAUSIBLE_DOMAIN`: Plausible, cookieless and aggregate, so it needs no consent;
 * - `NEXT_PUBLIC_META_PIXEL_ID`: the Meta Pixel, loaded **only after the visitor accepts** marketing cookies;
 * - `NEXT_PUBLIC_POSTHOG_KEY`: PostHog product analytics (funnels, retention), cookieless until the visitor
 *   accepts, then remembered across visits.
 * Events never carry personal data: no email, no name, no trip content, no amounts. The only property is the
 * page's `locale`. Every address they carry goes through the scrubber (`lib/safe-url.ts`), and the Pixel, which
 * cannot be scrubbed, sends nothing from an address that shows a secret. The team's own devices send nothing
 * (`docs/engineering/analytics.md`).
 */

import type { PostHogConfig } from 'posthog-js';
import { exposesSecret, safeUrl, scrubPath, scrubUrls } from './safe-url';
import { shortLinkTags } from './short-links';

export const CONSENT_COOKIE = 'globetrot.consent';
export type Consent = 'granted' | 'denied';

/** The moments a campaign optimises for, and the product's own steps (funnel and retention). */
export type ConversionEvent =
  | 'cta_click'
  | 'plan_saved'
  | 'sign_up'
  | 'first_trip'
  | 'trip_shared'
  | 'trailer_played'
  | 'trailer_finished'
  | 'trailer_video_made'
  | 'trailer_video_sent'
  | 'plan_built'
  | 'estimate_shown'
  | 'trip_created'
  | 'savings_goal_set'
  | 'savings_checkin'
  | 'member_invited'
  | 'member_joined'
  | 'pass_bought'
  | 'pass_offer_seen'
  | 'pass_offer_click'
  | 'reach_shown'
  | 'reach_shared'
  | 'lead_submitted'
  | 'lead_captured';

const CONVERSION_EVENTS: readonly ConversionEvent[] = [
  'cta_click',
  'plan_saved',
  'sign_up',
  'first_trip',
  'trip_shared',
  'trailer_played',
  'trailer_finished',
  'trailer_video_made',
  'trailer_video_sent',
  'plan_built',
  'estimate_shown',
  'trip_created',
  'savings_goal_set',
  'savings_checkin',
  'member_invited',
  'member_joined',
  'pass_bought',
  'pass_offer_seen',
  'pass_offer_click',
  'reach_shown',
  'reach_shared',
  'lead_submitted',
  'lead_captured',
];

/**
 * Only the campaign moments reach the Meta Pixel; the product steps stay in Plausible and PostHog. The interest
 * list's events (#192) stay out of the Pixel too.
 */
const META_EVENTS: Partial<
  Record<ConversionEvent, [method: 'track' | 'trackCustom', name: string]>
> = {
  cta_click: ['trackCustom', 'StartPlanningClick'],
  plan_saved: ['track', 'Lead'],
  sign_up: ['track', 'CompleteRegistration'],
  first_trip: ['trackCustom', 'FirstTripCreated'],
  trip_shared: ['trackCustom', 'TripShared'],
};

/**
 * Plausible's events endpoint: `/api/event` on the host of `NEXT_PUBLIC_PLAUSIBLE_SRC` (plausible.io, or a
 * self-hosted Plausible), where Plausible's own script would post them.
 */
function plausibleEndpoint(src: string | undefined): string | null {
  try {
    return new URL('/api/event', src || 'https://plausible.io/js/script.js').href;
  } catch {
    return null;
  }
}

export const analyticsConfig = () => ({
  plausibleDomain: process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN || null,
  plausibleEndpoint: plausibleEndpoint(process.env.NEXT_PUBLIC_PLAUSIBLE_SRC),
  metaPixelId: /^\d{5,20}$/.test(process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '')
    ? (process.env.NEXT_PUBLIC_META_PIXEL_ID as string)
    : null,
  posthogKey: process.env.NEXT_PUBLIC_POSTHOG_KEY || null,
  posthogHost: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
});

/** Whether any measurement is configured at all; without it there is nothing to exclude or ask. */
export const measurementConfigured = () => {
  const { plausibleDomain, metaPixelId, posthogKey } = analyticsConfig();
  return Boolean(plausibleDomain || metaPixelId || posthogKey);
};

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    posthog?: { capture: (event: string) => void };
  }
}

export function readConsent(): Consent | null {
  if (typeof document === 'undefined') return null;
  const match = new RegExp(`(?:^|; )${CONSENT_COOKIE.replace('.', '\\.')}=(granted|denied)`).exec(
    document.cookie,
  );
  return (match?.[1] as Consent | undefined) ?? null;
}

export function writeConsent(consent: Consent) {
  document.cookie = `${CONSENT_COOKIE}=${consent}; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
  window.dispatchEvent(new CustomEvent('globetrot:consent', { detail: consent }));
}

// ---------------------------------------------------------------------------------------------------------------
// The team's own devices (the internal mark)
// ---------------------------------------------------------------------------------------------------------------

/** A browser marked as the team's: it sends nothing until the mark is cleared. Kept on the device only. */
export const INTERNAL_KEY = 'globetrot.internal';
/** `?interno=1` on any page marks the browser, `?interno=0` clears it (`docs/engineering/analytics.md`). */
export const INTERNAL_PARAM = 'interno';
/**
 * The account a tab last asked about (is it an admin?), so it asks once per account and visit. Keyed by the
 * account's id: another account signing in on the same tab is asked about again.
 */
export const ADMIN_CHECKED_KEY = 'globetrot.admin_checked';
export const INTERNAL_EVENT = 'globetrot:internal';

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function browserStore(kind: 'localStorage' | 'sessionStorage'): KeyValueStore | null {
  try {
    return typeof window === 'undefined' ? null : window[kind];
  } catch {
    // Storage can be switched off; measurement then just has less to go on.
    return null;
  }
}

/** What a page address asks of the internal mark: `true` to set it, `false` to clear it, `null` for nothing. */
export function internalParam(search: string): boolean | null {
  const value = new URLSearchParams(search).get(INTERNAL_PARAM);
  return value === '1' ? true : value === '0' ? false : null;
}

export function isInternal(store: KeyValueStore | null = browserStore('localStorage')): boolean {
  try {
    return store?.getItem(INTERNAL_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Whether this page view must send nothing: the device is marked, or the address is marking it right now (the
 * mark is written a moment later, and the first pageview must not slip through before it).
 */
export function isExcluded(
  search: string,
  store: KeyValueStore | null = browserStore('localStorage'),
): boolean {
  const asked = internalParam(search);
  return asked ?? isInternal(store);
}

export function setInternal(
  on: boolean,
  store: KeyValueStore | null = browserStore('localStorage'),
) {
  try {
    if (on) store?.setItem(INTERNAL_KEY, '1');
    else store?.removeItem(INTERNAL_KEY);
  } catch {
    // Nothing to remember it in: the page still sends nothing while `?interno=1` is in the address.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(INTERNAL_EVENT));
}

/** Whether this tab still has to ask if `accountId` is an admin (never asked, or asked about another account). */
export function adminCheckNeeded(
  accountId: string,
  store: KeyValueStore | null = browserStore('sessionStorage'),
): boolean {
  try {
    return store?.getItem(ADMIN_CHECKED_KEY) !== accountId;
  } catch {
    return true;
  }
}

/** Remembers that this tab asked about `accountId`. */
export function rememberAdminCheck(
  accountId: string,
  store: KeyValueStore | null = browserStore('sessionStorage'),
) {
  try {
    store?.setItem(ADMIN_CHECKED_KEY, accountId);
  } catch {
    // Nothing to remember it in: the next signed-in page asks again.
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Once per action
// ---------------------------------------------------------------------------------------------------------------

const ONCE_KEY = 'globetrot.tracked';
const ONCE_LIMIT = 50;

/**
 * `true` the first time this tab sees `id`, `false` after. A re-render, a reload or a back button then never
 * counts the same action twice. Without storage it lets the event through.
 */
export function firstTime(
  id: string,
  store: KeyValueStore | null = browserStore('sessionStorage'),
): boolean {
  if (!store) return true;
  try {
    const seen = (store.getItem(ONCE_KEY) ?? '').split('|').filter(Boolean);
    if (seen.includes(id)) return false;
    store.setItem(ONCE_KEY, [...seen, id].slice(-ONCE_LIMIT).join('|'));
  } catch {
    // Fall through: better one count too many than a page that breaks.
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------------------------------------------

export type AnalyticsLocale = 'en' | 'pt-BR';

/** The language the page is shown in, the one property every event and pageview carries. */
export function pageLocale(): AnalyticsLocale {
  return typeof document !== 'undefined' && document.documentElement.lang === 'pt-BR'
    ? 'pt-BR'
    : 'en';
}

/**
 * The events PostHog may send: pageviews, page leaves and the events above. What a PostHog project setting can
 * switch on (heatmaps, exception capture, web vitals, dead clicks, surveys) is dropped too: those events carry
 * addresses in shapes this file does not scrub (a heatmap is keyed by the raw address).
 */
const POSTHOG_EVENTS = new Set<string>(['$pageview', '$pageleave', ...CONVERSION_EVENTS]);

/**
 * PostHog's last step before an event leaves (pageviews included): nothing from the team's devices, only the
 * events above, every address scrubbed (`lib/safe-url.ts`: no token, trip id or handle, in the path or in `next`),
 * the page's title dropped (a shared trip's title is its owner's), and the page's `locale` added. It never adds
 * anything else.
 */
export function prepareEvent<T extends { event?: string; properties?: Record<string, unknown> }>(
  event: T | null,
  excluded: boolean,
  locale: AnalyticsLocale,
): T | null {
  if (!event || excluded || !POSTHOG_EVENTS.has(event.event ?? '')) return null;
  const properties = { ...event.properties };
  delete properties.title;
  return { ...scrubUrls(event), properties: { ...scrubUrls(properties), locale } };
}

/**
 * PostHog's settings (ADR-0021): cookieless until the visitor accepts; no autocapture, session recording, heatmaps,
 * exception capture, web vitals or dead clicks, whatever the project's settings say; no feature-flag request (the
 * app has no flags, and that request carries the raw first address, outside `before_send`); and every event through
 * `prepareEvent`, checked as it leaves, so a device marked later stops at once.
 */
export function posthogConfig(host: string, granted: boolean): Partial<PostHogConfig> {
  return {
    api_host: host,
    persistence: granted ? 'localStorage+cookie' : 'memory',
    cookieless_mode: 'on_reject',
    opt_out_capturing_by_default: !granted,
    person_profiles: 'identified_only',
    advanced_disable_flags: true,
    autocapture: false,
    disable_session_recording: true,
    capture_heatmaps: false,
    capture_exceptions: false,
    capture_performance: false,
    capture_dead_clicks: false,
    capture_pageview: 'history_change',
    before_send: (event) => prepareEvent(event, isInternal(), pageLocale()),
  };
}

/** What Plausible receives for a pageview or an event: the scrubbed address and referrer, and the locale. */
export function plausiblePayload(
  name: string,
  domain: string,
  page: { readonly href: string; readonly referrer: string },
  locale: AnalyticsLocale,
) {
  return {
    n: name,
    u: safeUrl(page.href),
    d: domain,
    r: page.referrer ? safeUrl(page.referrer) : null,
    p: { locale },
  };
}

/** Local addresses are not counted, as Plausible's own script does not count them. */
const LOCAL_HOST = /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/;

/**
 * Sends a pageview or an event to Plausible's events API, built here rather than by Plausible's script: the script
 * sends the raw address and referrer, so a token or an id in either would leave. Nothing from a team device, a
 * local address or an automated browser (as Plausible's script).
 */
export function sendToPlausible(name: 'pageview' | ConversionEvent) {
  const { plausibleDomain, plausibleEndpoint } = analyticsConfig();
  if (!plausibleDomain || !plausibleEndpoint || typeof window === 'undefined') return;
  try {
    if (isExcluded(window.location.search) || LOCAL_HOST.test(window.location.hostname)) return;
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    const page = { href: window.location.href, referrer: document.referrer };
    void fetch(plausibleEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(plausiblePayload(name, plausibleDomain, page, pageLocale())),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Measurement must never break the page.
  }
}

/**
 * Meta's Pixel base code without what would send a raw address by itself: no PageView on load, none on every
 * history change (`disablePushState`), no automatic events or page metadata (`autoConfig`). Page views go through
 * `metaPageView()` and conversions through `track()`, only from an address that shows no secret.
 */
export const metaPixelLoader = (
  id: string,
) => `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}
(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq.disablePushState=true;
fbq('set','autoConfig',false,'${id}');fbq('init','${id}');`;

/** Loads the Pixel once (after consent, from an address that shows no secret: `app/analytics.tsx`). */
export function loadMetaPixel(id: string) {
  if (typeof document === 'undefined' || window.fbq) return;
  const script = document.createElement('script');
  script.id = 'meta-pixel';
  script.text = metaPixelLoader(id);
  document.head.appendChild(script);
}

/**
 * Whether the Pixel may send from this page. It always sends the raw address and the raw referrer, so neither may
 * show a secret (`exposesSecret`): not `/app/invite/<token>`, `/app/trips/<id>` or `/t/<slug>`, nor
 * `/login?next=/app/invite/<token>`, nor a list or password-reset link.
 */
export function rawAddressSafe(
  href: string = window.location.href,
  referrer: string = document.referrer,
): boolean {
  return !exposesSecret(href) && !exposesSecret(referrer);
}

function pixelMaySend(): boolean {
  return readConsent() === 'granted' && Boolean(window.fbq) && rawAddressSafe();
}

/** The Pixel's PageView for the page now shown, when the Pixel is loaded and may send from it. */
export function metaPageView() {
  if (pixelMaySend()) window.fbq?.('track', 'PageView');
}

/**
 * Records a conversion in whatever is loaded; does nothing when nothing is configured or allowed, or on a team
 * device. With `once`, the same action (`event` + `once`, for example a trip's id) counts a single time per tab.
 */
export function track(event: ConversionEvent, once?: string) {
  if (typeof window === 'undefined') return;
  try {
    if (isExcluded(window.location.search)) return;
    if (once !== undefined && !firstTime(`${event}:${once}`)) return;
    sendToPlausible(event);
    window.posthog?.capture(event);
    const meta = META_EVENTS[event];
    if (meta && pixelMaySend()) window.fbq?.(meta[0], meta[1]);
  } catch {
    // Measurement must never break the page.
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Events finished on the server
// ---------------------------------------------------------------------------------------------------------------

/**
 * A server action or route that finishes an action and redirects (a trip created, the onboarding done) leaves the
 * event here for the next page to send. Short-lived, readable by the page, and it holds only event names and an
 * id to count each one once.
 */
export const EVENTS_COOKIE = 'globetrot.events';
const ONCE_PATTERN = /^[\w-]{1,64}$/;

export interface PendingEvent {
  readonly event: ConversionEvent;
  readonly once: string;
}

export function parsePendingEvents(raw: string | undefined | null): PendingEvent[] {
  if (!raw) return [];
  let text: string;
  try {
    text = decodeURIComponent(raw);
  } catch {
    return [];
  }
  return text.split('|').flatMap((part) => {
    const [event, once] = part.split('~');
    return CONVERSION_EVENTS.includes(event as ConversionEvent) && once && ONCE_PATTERN.test(once)
      ? [{ event: event as ConversionEvent, once }]
      : [];
  });
}

interface CookieWriter {
  get(name: string): { value: string } | undefined;
  set(
    name: string,
    value: string,
    options: { path: string; maxAge: number; sameSite: 'lax'; httpOnly: boolean; secure: boolean },
  ): unknown;
}

/** Leaves events for the next page (see `EVENTS_COOKIE`). Called on the server, before the redirect. */
export function queueEvents(store: CookieWriter, ...events: PendingEvent[]) {
  const kept = [...parsePendingEvents(store.get(EVENTS_COOKIE)?.value), ...events]
    .filter((item) => ONCE_PATTERN.test(item.once))
    .slice(-10);
  if (kept.length === 0) return;
  store.set(
    EVENTS_COOKIE,
    encodeURIComponent(kept.map((item) => `${item.event}~${item.once}`).join('|')),
    {
      path: '/',
      maxAge: 120,
      sameSite: 'lax',
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
    },
  );
}

/** Sends and clears the events the server left; each counts once thanks to its id. */
export function flushPendingEvents() {
  if (typeof document === 'undefined') return;
  const match = new RegExp(`(?:^|; )${EVENTS_COOKIE.replace('.', '\\.')}=([^;]*)`).exec(
    document.cookie,
  );
  if (!match) return;
  document.cookie = `${EVENTS_COOKIE}=; path=/; max-age=0; samesite=lax`;
  for (const item of parsePendingEvents(match[1])) track(item.event, item.once);
}

// ---------------------------------------------------------------------------------------------------------------
// Where a visit came from
// ---------------------------------------------------------------------------------------------------------------

/**
 * The origin of a visit, kept in the tab's `sessionStorage` from its first page: no cookie, no id, gone when the
 * tab closes. The interest list and the sign-up send it along (#192).
 */
export const ORIGIN_KEY = 'globetrot.origin';
const ORIGIN_MAX = 100;

export interface VisitOrigin {
  readonly utmSource: string;
  readonly utmMedium: string;
  readonly utmCampaign: string;
  /** The referring site's domain only, never its address; empty for a direct visit or the site itself. */
  readonly referrer: string;
  /** The first page's path, at most two segments deep and scrubbed (`/t/:slug`), so no token in a path is kept. */
  readonly landing: string;
}

export function visitOrigin(input: {
  search: string;
  referrer: string;
  host: string;
  pathname: string;
}): VisitOrigin {
  const params = new URLSearchParams(input.search);
  const cut = (value: string | null) => (value ?? '').trim().slice(0, ORIGIN_MAX);
  let referrer = '';
  try {
    const from = new URL(input.referrer).hostname.replace(/^www\./, '');
    if (from !== input.host.replace(/^www\./, '')) referrer = from;
  } catch {
    // No referrer, or not a URL: a direct visit.
  }
  const landing = scrubPath(`/${input.pathname.split('/').filter(Boolean).slice(0, 2).join('/')}`);
  // A short link (`/viajar`) counts as its campaign, unless the address carries tags of its own.
  const tags = params.has('utm_source') ? undefined : shortLinkTags(input.pathname);
  return {
    utmSource: tags?.source ?? cut(params.get('utm_source')),
    utmMedium: tags?.medium ?? cut(params.get('utm_medium')),
    utmCampaign: tags?.campaign ?? cut(params.get('utm_campaign')),
    referrer: cut(referrer),
    landing: cut(landing),
  };
}

/** Keeps the origin of the visit's first page; later pages of the same tab change nothing. */
export function rememberVisitOrigin(
  input: Parameters<typeof visitOrigin>[0],
  store: KeyValueStore | null = browserStore('sessionStorage'),
) {
  try {
    if (!store || store.getItem(ORIGIN_KEY)) return;
    store.setItem(ORIGIN_KEY, JSON.stringify(visitOrigin(input)));
  } catch {
    // No storage: the lead and the sign-up go without an origin.
  }
}

/** The origin kept for this tab, or `null` when there is none or it was tampered with. */
export function readVisitOrigin(
  store: KeyValueStore | null = browserStore('sessionStorage'),
): VisitOrigin | null {
  try {
    const value: unknown = JSON.parse(store?.getItem(ORIGIN_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null) return null;
    const fields = ['utmSource', 'utmMedium', 'utmCampaign', 'referrer', 'landing'] as const;
    const record = value as Record<string, unknown>;
    if (!fields.every((field) => typeof record[field] === 'string')) return null;
    return Object.fromEntries(
      fields.map((field) => [field, (record[field] as string).slice(0, ORIGIN_MAX)]),
    ) as unknown as VisitOrigin;
  } catch {
    return null;
  }
}
