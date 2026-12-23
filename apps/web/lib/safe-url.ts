/**
 * The one scrubber for every address that leaves the site for a third party: PostHog, Plausible and Sentry get
 * their addresses from here, and the Meta Pixel, which always sends the raw address, sends nothing while the address
 * shows anything this scrubber would hide (`exposesSecret`). Sink by sink:
 * `docs/engineering/analytics.md#what-leaves-in-an-address`.
 *
 * A scrubbed address keeps the page and its campaign tags only:
 * - a part of the path that is a secret or names a trip or a person becomes a placeholder (`/app/invite/:token`,
 *   `/app/trips/:id`, `/t/:slug`), so pages are still counted, one row per kind of page;
 * - every query parameter is dropped (a list email's `token`, a password reset's `token`) except the `utm_*` tags
 *   and `next` (where a log-in or sign-up page sends the person afterwards), which is scrubbed the same way;
 * - the fragment is dropped.
 */

/**
 * Paths whose next part is a secret or names a trip or a person, and the placeholder it becomes: the pages, then
 * the API as the browser and the web server call it (Sentry's breadcrumbs).
 */
const SECRET_PARTS: readonly (readonly [prefix: string, placeholder: string])[] = [
  ['/app/invite/', ':token'], // an invite link: whoever holds it can join the trip (ADR-0024)
  ['/t/', ':slug'], // a shared trip: the slug is the key that opens it, and turning the link off revokes it
  ['/app/trips/', ':id'],
  ['/app/community/p/', ':id'],
  ['/app/community/u/', ':handle'], // a person's public name
  ['/api/auth/reset-password/', ':token'],
  ['/v1/invites/', ':token'],
  ['/v1/shared/', ':slug'],
  ['/v1/community/people/', ':handle'],
];

const SECRET_RULES = SECRET_PARTS.map(
  ([prefix, placeholder]) => [new RegExp(`^(${prefix})[^/]+`, 'i'), `$1${placeholder}`] as const,
);

/** Any other part shaped like an id (a UUID) or a token (`newToken()`: 22 random base64url characters). */
const ID_SHAPED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_SHAPED = /^(?=.*[A-Z])[\w-]{20,}$/;

/** `path` (no query) with every secret or identifying part replaced by its placeholder. */
export function scrubPath(path: string): string {
  const named = SECRET_RULES.reduce(
    (current, [rule, replacement]) => current.replace(rule, replacement),
    path,
  );
  return named
    .split('/')
    .map((part) => (ID_SHAPED.test(part) ? ':id' : TOKEN_SHAPED.test(part) ? ':token' : part))
    .join('/');
}

const KEPT_PARAM = /^utm_[a-z_]+$/;
const NEXT_PARAM = 'next';
const BASE = 'http://relative.invalid';
/** A path on this site (`/…`), not a protocol-relative address (`//host/…`). */
const isPath = (value: string) => value.startsWith('/') && !value.startsWith('//');
/** Query values keep `/` and `:` readable (`next=/app/invite/:token`); both are valid in a query. */
const encode = (value: string) =>
  encodeURIComponent(value).replace(/%(2F|3A)/gi, (code) => decodeURIComponent(code));

/**
 * `url` scrubbed (see the top of this file). Anything that is not an address (`$direct`, an empty referrer) is kept
 * as it is.
 */
export function safeUrl(url: string, depth = 0): string {
  const absolute = /^https?:\/\//i.test(url);
  if (!absolute && !isPath(url)) return url;
  try {
    const parsed = new URL(url, BASE);
    const kept: string[] = [];
    for (const [name, value] of parsed.searchParams) {
      if (KEPT_PARAM.test(name)) kept.push(`${name}=${encode(value)}`);
      else if (name === NEXT_PARAM && isPath(value) && depth < 2) {
        kept.push(`${NEXT_PARAM}=${encode(safeUrl(value, depth + 1))}`);
      }
    }
    const path = `${scrubPath(parsed.pathname)}${kept.length > 0 ? `?${kept.join('&')}` : ''}`;
    return absolute ? `${parsed.origin}${path}` : path;
  } catch {
    return scrubPath(url.split(/[?#]/)[0] ?? '');
  }
}

/**
 * An address inside a text: an absolute URL, or a path that starts after a space or a quote (not inside a host or a
 * file name). Trailing punctuation is left out, so the sentence around it is kept.
 */
const ADDRESS_IN_TEXT =
  /https?:\/\/[^\s/?#"'<>]+(?:\/(?:[^\s"'<>]*[^\s"'<>.,;:!?)])?)?|(?<![\w/:.-])\/(?:[^\s"'<>]*[^\s"'<>.,;:!?)])?/gi;

/** Every address quoted in a text (`GET /app/invite/…`, an error message) scrubbed; the rest is kept. */
export function scrubText(text: string): string {
  return text.replace(ADDRESS_IN_TEXT, (address) => safeUrl(address));
}

/**
 * Pages whose address carries a token that acts for a person in its query (confirm or leave the list, reset a
 * password).
 */
const TOKEN_PAGES = ['/list/', '/reset-password'];

export function carriesToken(pathname: string): boolean {
  return TOKEN_PAGES.some((prefix) =>
    prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix,
  );
}

/** Query parameters that are a secret or name a person: any `…token…`, and a referral code (`?ref=`). */
const SECRET_PARAM = /token|^ref$/i;
/** What a person saves, on "Where can I go?" (`/pra-onde-da`, `/where-can-i-go`) and on the way to the planner. */
const AMOUNT_PARAM = /^(?:guardo|tenho|monthly|saved)$/i;

/**
 * Whether the raw `url` (the page's address, or `document.referrer`) shows a secret or names a trip or a person: in
 * its path, as a token page, as a secret parameter or an id (`?confirmDelete=<trip id>`), or inside another address
 * it carries (`next`, a callback), or an amount someone typed. The Meta Pixel sends the raw address and the raw referrer, so it sends nothing
 * while this holds for either. Campaign click ids (`fbclid`, `gclid`) are not secrets and do not count.
 */
export function exposesSecret(url: string, depth = 0): boolean {
  if (!url) return false;
  if (depth > 2) return true;
  let parsed: URL;
  try {
    parsed = new URL(url, BASE);
  } catch {
    return true;
  }
  if (carriesToken(parsed.pathname) || scrubPath(parsed.pathname) !== parsed.pathname) return true;
  for (const [name, value] of parsed.searchParams) {
    if (SECRET_PARAM.test(name) || AMOUNT_PARAM.test(name) || ID_SHAPED.test(value)) return true;
    if (/^(?:\/|https?:\/\/)/i.test(value) && exposesSecret(value, depth + 1)) return true;
  }
  return false;
}

const URL_KEY = /url|referrer|pathname/i;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

function scrubValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrubValue);
  return isPlainObject(value) ? scrubUrls(value) : value;
}

/**
 * Every property named like an address (`$current_url`, `$referrer`, `$pathname`, `$initial_pathname`,
 * `$session_entry_url`, `$prev_pageview_pathname`…), at any depth (`$set`, `$set_once`), scrubbed. PostHog's last
 * step before sending.
 */
export function scrubUrls<T extends Record<string, unknown>>(record: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    out[key] = typeof value === 'string' && URL_KEY.test(key) ? safeUrl(value) : scrubValue(value);
  }
  return out as T;
}

/** The parts of Sentry's `Breadcrumb` read here (all optional there too). */
interface BreadcrumbShape {
  message?: string;
  data?: Record<string, unknown>;
}

/**
 * A Sentry breadcrumb with its addresses scrubbed: `url` of a request, `from` and `to` of a navigation, and any
 * address quoted in its message or in a console call's arguments.
 */
export function scrubBreadcrumb<B extends object>(breadcrumb: B): B {
  const source = breadcrumb as BreadcrumbShape;
  const message = typeof source.message === 'string' ? scrubText(source.message) : undefined;
  if (!source.data && message === source.message) return breadcrumb;
  const out: BreadcrumbShape = { ...source };
  if (message !== undefined) out.message = message;
  if (source.data) {
    const data = { ...source.data };
    for (const key of ['url', 'from', 'to']) {
      const value = data[key];
      if (typeof value === 'string') data[key] = safeUrl(value);
    }
    if (Array.isArray(data.arguments)) {
      data.arguments = data.arguments.map((item: unknown) =>
        typeof item === 'string' ? scrubText(item) : item,
      );
    }
    out.data = data;
  }
  return out as B;
}

/** The parts of Sentry's `ErrorEvent` read here (all optional there too). */
interface ErrorEventShape {
  message?: string;
  transaction?: string;
  request?: { url?: string; method?: string; headers?: Record<string, string> };
  user?: unknown;
  contexts?: Record<string, Record<string, unknown> | undefined>;
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: BreadcrumbShape[];
}

/** The request headers an event keeps: the browser, and where the page was opened from (scrubbed). */
const KEPT_HEADER = /^(?:user-agent|referer)$/i;

/**
 * A Sentry error event that carries nothing about the person and no secret: the request keeps only its scrubbed
 * address, its method, the `User-Agent` and the scrubbed `Referer` (no cookies, no other header such as Next's
 * router state, no body or query string), the user (an IP address) is dropped, and every address left (the request
 * path Next.js reports, the transaction name, the message, every breadcrumb) is scrubbed.
 */
export function scrubErrorEvent<E extends object>(event: E): E {
  const source = event as ErrorEventShape;
  const out: ErrorEventShape = { ...source };
  delete out.user;
  if (source.request) {
    const { url, method, headers } = source.request;
    const request: NonNullable<ErrorEventShape['request']> = {};
    if (typeof url === 'string') request.url = safeUrl(url);
    if (method) request.method = method;
    if (headers) {
      request.headers = Object.fromEntries(
        Object.entries(headers)
          .filter(([name]) => KEPT_HEADER.test(name))
          .map(([name, value]) => [name, /^referer$/i.test(name) ? safeUrl(value) : value]),
      );
    }
    out.request = request;
  }
  if (typeof source.transaction === 'string') out.transaction = scrubText(source.transaction);
  if (typeof source.message === 'string') out.message = scrubText(source.message);
  const nextjs = source.contexts?.nextjs;
  if (nextjs && typeof nextjs.request_path === 'string') {
    out.contexts = {
      ...source.contexts,
      nextjs: { ...nextjs, request_path: safeUrl(nextjs.request_path) },
    };
  }
  if (source.exception?.values) {
    out.exception = {
      ...source.exception,
      values: source.exception.values.map((value) =>
        typeof value.value === 'string' ? { ...value, value: scrubText(value.value) } : value,
      ),
    };
  }
  if (source.breadcrumbs) out.breadcrumbs = source.breadcrumbs.map(scrubBreadcrumb);
  return out as E;
}

/**
 * Sentry's privacy settings, the same in the browser (`instrumentation-client.ts`) and on the server
 * (`instrumentation.ts`): tracing off, no IP address, cookies, bodies or query strings collected, and every event and
 * breadcrumb scrubbed before it leaves.
 */
export function sentryPrivacy() {
  return {
    tracesSampleRate: 0,
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
    beforeSend: scrubErrorEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
