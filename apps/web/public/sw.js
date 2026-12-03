/* global self, caches */
/*
 * Globetrot offline reading (ADR-0027). Keeps the last version of the current trip's screens and the app's
 * static files, so a trip can be read without a connection. Only these pages are touched; everything else
 * (the API, sign-in, other pages) goes straight to the network. Signing out empties the cache.
 */
const CACHE = 'globetrot-trip-v3';
const TRIP_PAGES = ['/app/today', '/app/trip', '/app/board', '/app/budget', '/app/lists'];
/** The home-screen icon opens `/app` and people type the site's address: without a connection, both open the trip. */
const DOORS = ['/', '/app'];
const TRIP_HOME = '/app/trip';
const NETWORK_TIMEOUT_MS = 6000;
/** Set on sign-out: from then on this worker saves nothing and steps aside. */
let stopped = false;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

/** Saves a trip screen with the styles and scripts its page names (the HTML alone would open bare); says if it did. */
async function keep(cache, path) {
  const response = await fetch(path, { credentials: 'same-origin' });
  // A redirect is the sign-in page or another screen, never this one.
  if (!response.ok || response.redirected || stopped) return false;
  const html = await response.clone().text();
  await cache.put(path, response);
  const files = new Set(html.match(/\/_next\/static\/[\w\-./~%]+\.(?:css|js|woff2)/g) || []);
  await Promise.all(
    [...files].map(async (file) => {
      if (!(await cache.match(file))) await cache.add(file).catch(() => undefined);
    }),
  );
  return true;
}

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'clear') {
    stopped = true;
    event.waitUntil(caches.delete(CACHE));
  }
  if (type === 'warm') {
    // Saves every trip screen now, so all of them work offline, not only the ones opened.
    event.waitUntil(
      caches
        .open(CACHE)
        .then((cache) =>
          Promise.all(TRIP_PAGES.map((path) => keep(cache, path).catch(() => false))),
        )
        // The page that asked tells the person whether the trip is saved.
        .then((kept) => event.ports[0] && event.ports[0].postMessage(kept.every(Boolean))),
    );
  }
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (stopped || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/_next/static/')) {
    // Fingerprinted files never change: the cache first.
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  if (request.mode === 'navigate' && DOORS.includes(url.pathname)) {
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .match(TRIP_HOME)
          .then((hit) => (hit ? Response.redirect(TRIP_HOME, 302) : Response.error())),
      ),
    );
    return;
  }

  if (request.mode === 'navigate' && TRIP_PAGES.includes(url.pathname)) {
    // The network first, so the page is always fresh online; the saved copy when it does not answer.
    event.respondWith(
      withTimeout(fetch(request), NETWORK_TIMEOUT_MS)
        .then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(url.pathname, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(url.pathname)
            .then(
              (hit) =>
                hit ||
                new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } }),
            ),
        ),
    );
  }
});
