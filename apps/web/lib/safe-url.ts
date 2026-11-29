/**
 * Page addresses that leave the site for a third party (PostHog, Sentry) keep the page and its campaign tags
 * only. Every other query parameter (the interest list's `token`, a password reset's `token`) and the fragment are
 * dropped, on every page, so no link that acts for a person ever lands in a tool's database (#192).
 */

const KEPT_PARAM = /^utm_[a-z_]+$/;
const BASE = 'http://relative.invalid';

/** `url` without any query parameter but `utm_*`, and without the fragment. Anything that is not a URL is kept. */
export function safeUrl(url: string): string {
  const absolute = /^https?:\/\//i.test(url);
  if (!absolute && !url.startsWith('/')) return url;
  try {
    const parsed = new URL(url, BASE);
    const kept = new URLSearchParams();
    for (const [name, value] of parsed.searchParams) {
      if (KEPT_PARAM.test(name)) kept.append(name, value);
    }
    const query = kept.toString();
    const path = `${parsed.pathname}${query ? `?${query}` : ''}`;
    return absolute ? `${parsed.origin}${path}` : path;
  } catch {
    return url.split(/[?#]/)[0] ?? '';
  }
}

/**
 * Pages whose address carries a token that acts for a person (confirm or leave the list, reset a password). The
 * third-party scripts that send the raw address on load (the Meta Pixel, Plausible) are not loaded there.
 */
const TOKEN_PAGES = ['/list/', '/reset-password'];

export function carriesToken(pathname: string): boolean {
  return TOKEN_PAGES.some((prefix) =>
    prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix,
  );
}

const URL_KEY = /url|referrer/i;

/**
 * Every property named like an address (`$current_url`, `$referrer`, `$initial_current_url`,
 * `$session_entry_url`…), also inside `$set` and `$set_once`, made safe. PostHog's last step before sending.
 */
export function scrubUrls<T extends Record<string, unknown>>(record: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === 'string' && URL_KEY.test(key)) out[key] = safeUrl(value);
    else if ((key === '$set' || key === '$set_once') && typeof value === 'object' && value) {
      out[key] = scrubUrls(value as Record<string, unknown>);
    } else out[key] = value;
  }
  return out as T;
}

/** The parts of Sentry's `Breadcrumb` read here (all optional there too). */
interface BreadcrumbLike {
  category?: string;
  message?: string;
  data?: Record<string, unknown>;
}

/** A Sentry breadcrumb with its addresses (`url` of a request, `from` and `to` of a navigation) made safe. */
export function scrubBreadcrumb<B extends BreadcrumbLike>(breadcrumb: B): B {
  if (!breadcrumb.data) return breadcrumb;
  const data = { ...breadcrumb.data };
  for (const key of ['url', 'from', 'to']) {
    const value = data[key];
    if (typeof value === 'string') data[key] = safeUrl(value);
  }
  return { ...breadcrumb, data };
}

/** The parts of Sentry's `ErrorEvent` read here (all optional there too). */
interface ErrorEventLike {
  message?: string;
  request?: { url?: string; query_string?: unknown; headers?: Record<string, string> };
  breadcrumbs?: BreadcrumbLike[];
}

/** A Sentry error event without the query string: the page address, the `Referer` and every breadcrumb. */
export function scrubErrorEvent<E extends ErrorEventLike>(event: E): E {
  const scrubbed: ErrorEventLike = { ...event };
  if (event.request) {
    const request = { ...event.request };
    if (typeof request.url === 'string') request.url = safeUrl(request.url);
    delete request.query_string;
    if (request.headers) {
      const headers = { ...request.headers };
      for (const name of Object.keys(headers)) {
        if (name.toLowerCase() === 'referer') headers[name] = safeUrl(headers[name] ?? '');
      }
      request.headers = headers;
    }
    scrubbed.request = request;
  }
  if (event.breadcrumbs) scrubbed.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  return scrubbed as E;
}
