/* global window */
// Measures the built web app's first load the way a lab tool does (LCP, CLS, total blocking time, the longest
// main-thread task, bytes over the wire), at a throttled phone and a desktop, against the real API and
// PostgreSQL. Lighthouse is not a dependency, so this drives Chromium through Playwright and the DevTools
// protocol with Lighthouse's own throttling numbers (4x CPU, "slow 4G" for the phone).
//
// Needs what the journey needs (PostgreSQL migrated, Mailpit up, the built web and API), then:
//
//   pnpm --filter @globetrot/web perf
//
// PERF_WEB_PORT and PERF_API_PORT (default 3310 and 4310) keep it off a dev server; PERF_RUNS (default 3) runs per
// page, the median is reported; PERF_ONLY=landing,board limits the pages; PERF_DETAIL=1 lists each page's
// biggest scripts. Requests leaving this machine (map tiles, photos) are refused, so the numbers are for the app's
// own code and the run needs no keys. Timings vary with the machine: it is a tool, not a CI gate.
import { spawn } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import en from '../../../packages/i18n/messages/en.json' with { type: 'json' };

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const repoRoot = resolve(webRoot, '../..');
const WEB_PORT = Number(process.env.PERF_WEB_PORT ?? 3310);
const API_PORT = Number(process.env.PERF_API_PORT ?? 4310);
const WEB = `http://localhost:${WEB_PORT}`;
const MAIL = process.env.PERF_MAIL ?? 'http://localhost:8025';
const RUNS = Number(process.env.PERF_RUNS ?? 3);
const ONLY = process.env.PERF_ONLY?.split(',');

// Lighthouse's mobile and desktop presets, with DevTools throttling (latency and throughput already adjusted).
const PROFILES = {
  phone: {
    viewport: { width: 412, height: 823 },
    deviceScaleFactor: 1.75,
    isMobile: true,
    hasTouch: true,
    cpu: 4,
    network: {
      latency: 562.5,
      downloadThroughput: (1474.56 * 1024) / 8,
      uploadThroughput: (675 * 1024) / 8,
    },
  },
  desktop: {
    viewport: { width: 1350, height: 940 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    cpu: 1,
    network: {
      latency: 40,
      downloadThroughput: (10240 * 1024) / 8,
      uploadThroughput: (10240 * 1024) / 8,
    },
  },
};

const PAGES = [
  { name: 'landing', path: '/' },
  { name: 'landing pt-BR', path: '/?lang=pt-BR' },
  { name: 'signup', path: '/signup' },
  { name: 'itinerary', path: '/itineraries/portugal' },
  { name: 'trips', path: '/app/trips', signedIn: true },
  { name: 'trip', path: '/app/trip', signedIn: true },
  { name: 'board', path: '/app/board', signedIn: true },
  { name: 'budget', path: '/app/budget', signedIn: true },
].filter((page) => !ONLY || ONLY.some((name) => page.name.startsWith(name)));

const children = [];
let log = '';
function start(command, args, options) {
  const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk) => (log += chunk));
  child.stderr.on('data', (chunk) => (log += chunk));
  children.push(child);
}
async function waitFor(url, what) {
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((wait) => setTimeout(wait, 500));
  }
  throw new Error(`${what} did not start at ${url}\n${log.slice(-1500)}`);
}

if (!process.env.PERF_NO_SPAWN) {
  const standalone = resolve(webRoot, '.next/standalone/apps/web');
  const apiEntry = resolve(repoRoot, 'apps/api/dist/index.js');
  if (!existsSync(resolve(standalone, 'server.js')) || !existsSync(apiEntry)) {
    throw new Error(
      'Build first: pnpm turbo run build --filter=@globetrot/web --filter=@globetrot/api',
    );
  }
  cpSync(resolve(webRoot, '.next/static'), resolve(standalone, '.next/static'), {
    recursive: true,
  });
  cpSync(resolve(webRoot, 'public'), resolve(standalone, 'public'), { recursive: true });
  start('node', [apiEntry], {
    cwd: repoRoot,
    env: {
      ...process.env,
      API_PORT: String(API_PORT),
      BETTER_AUTH_URL: WEB,
      SMTP_HOST: process.env.SMTP_HOST ?? 'localhost',
      SMTP_PORT: process.env.SMTP_PORT ?? '1025',
      EMAIL_FROM: 'Globetrot <hello@globetrot.local>',
      WIKIPEDIA_PLACES: 'off',
    },
  });
  start('node', ['server.js'], {
    cwd: standalone,
    env: {
      ...process.env,
      PORT: String(WEB_PORT),
      HOSTNAME: '0.0.0.0',
      API_INTERNAL_URL: `http://localhost:${API_PORT}`,
      NODE_ENV: 'production',
    },
  });
  await waitFor(`http://localhost:${API_PORT}/health`, 'The API');
  await waitFor(`${WEB}/login`, 'The web app');
}

/** Refuses every request that leaves this machine, so a run is offline and steady. */
async function offline(context) {
  await context.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
}

async function mailLink(address) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const found = await (
      await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)
    ).json();
    const id = found.messages?.[0]?.ID;
    if (id) {
      const message = await (await fetch(`${MAIL}/api/v1/message/${id}`)).json();
      const link = (message.Text.match(/https?:\/\/[^\s"'<>]+/g) ?? []).find((url) =>
        /verify|token/.test(url),
      );
      if (link) return link;
    }
    await new Promise((wait) => setTimeout(wait, 250));
  }
  throw new Error(`no mail for ${address}`);
}

/** Signs up a fresh account, copies the Portugal example (four stops) and returns its saved session. */
async function signedInState(browser) {
  const context = await browser.newContext({ locale: 'en' });
  await offline(context);
  const page = await context.newPage();
  const email = `perf-${Date.now().toString(36)}@example.com`;
  await page.goto(`${WEB}/signup`);
  await page.waitForLoadState('networkidle');
  await page.getByLabel(en.auth.firstName, { exact: true }).fill('Ana');
  await page.getByLabel(en.auth.email, { exact: true }).fill(email);
  await page.getByLabel(en.auth.password, { exact: true }).fill('correct horse battery staple');
  await page.getByRole('button', { name: en.auth.signup.submit, exact: true }).click();
  await page.getByRole('heading', { name: en.auth.signup.sentTitle }).waitFor({ timeout: 20_000 });
  await page.goto(await mailLink(email));
  await page.waitForLoadState('networkidle');
  await page.goto(`${WEB}/app/trips?example=portugal`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: en.tripWorkspace.example.copy, exact: true }).click();
  await page.waitForURL(/\/app\/board$/, { timeout: 15_000 });
  // Step past any stamp celebration once, so the measured loads show the screens themselves.
  const celebration = page.getByRole('dialog', {
    name: en.listsPage.celebrationTitle,
    exact: true,
  });
  for (const path of ['/app/board', '/app/trip', '/app/budget', '/app/trips']) {
    await page.goto(`${WEB}${path}`);
    await page.waitForLoadState('networkidle');
    for (let shown = 0; shown < 9 && (await celebration.isVisible()); shown++) {
      await celebration.getByRole('button', { name: en.listsPage.continue }).click();
    }
  }
  const state = await context.storageState();
  await context.close();
  return state;
}

// Collects the paint and layout metrics from the first moment of the page.
const OBSERVERS = () => {
  const store = { lcp: 0, lcpNode: '', fcp: 0, shifts: [], tasks: [] };
  const describe = (node) =>
    !node || !node.tagName
      ? '?'
      : `${node.tagName.toLowerCase()}${typeof node.className === 'string' && node.className ? `.${node.className.split(' ')[0]}` : ''}`;
  window.__perf = store;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      store.lcp = entry.renderTime || entry.loadTime || entry.startTime;
      store.lcpNode = describe(entry.element);
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      if (entry.name === 'first-contentful-paint') store.fcp = entry.startTime;
  }).observe({ type: 'paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.hadRecentInput) continue;
      store.shifts.push({
        time: entry.startTime,
        value: entry.value,
        // What moved and by how much (top and height, before to after), so a shift can be traced to its cause.
        nodes: (entry.sources ?? []).map((source) => {
          const from = source.previousRect;
          const to = source.currentRect;
          return `${describe(source.node)}[y ${Math.round(from.y)}>${Math.round(to.y)} h ${Math.round(from.height)}>${Math.round(to.height)}]`;
        }),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      store.tasks.push({ start: entry.startTime, duration: entry.duration });
  }).observe({ type: 'longtask', buffered: true });
};

/** The largest session window of layout shifts (gaps under 1 s, windows of 5 s at most), as CLS defines it. */
function cumulativeShift(shifts) {
  let best = 0;
  let current = 0;
  let windowStart = 0;
  let last = -Infinity;
  for (const shift of shifts) {
    if (shift.time - last > 1000 || shift.time - windowStart > 5000) {
      current = 0;
      windowStart = shift.time;
    }
    current += shift.value;
    last = shift.time;
    best = Math.max(best, current);
  }
  return best;
}

async function measure(browser, target, profileName, state) {
  const profile = PROFILES[profileName];
  const context = await browser.newContext({
    viewport: profile.viewport,
    deviceScaleFactor: profile.deviceScaleFactor,
    isMobile: profile.isMobile,
    hasTouch: profile.hasTouch,
    locale: 'en',
    storageState: target.signedIn ? state : undefined,
  });
  await offline(context);
  await context.addInitScript(OBSERVERS);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...profile.network });
  const types = new Map();
  const urls = new Map();
  const transfer = { total: 0, script: 0, document: 0, font: 0, image: 0, scripts: [] };
  cdp.on('Network.responseReceived', ({ requestId, type, response }) => {
    types.set(requestId, type);
    urls.set(requestId, response.url);
  });
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    transfer.total += encodedDataLength;
    const type = types.get(requestId);
    if (type === 'Script') {
      transfer.script += encodedDataLength;
      transfer.scripts.push({ url: urls.get(requestId), bytes: encodedDataLength });
    }
    if (type === 'Document') transfer.document += encodedDataLength;
    if (type === 'Font') transfer.font += encodedDataLength;
    if (type === 'Image') transfer.image += encodedDataLength;
  });
  const response = await page.goto(`${WEB}${target.path}`, { waitUntil: 'load', timeout: 120_000 });
  if (!response?.ok()) throw new Error(`${target.path} answered ${response?.status()}`);
  await page.waitForLoadState('networkidle', { timeout: 60_000 }).catch(() => undefined);
  await page.waitForTimeout(profile.cpu > 1 ? 4000 : 1500);
  const raw = await page.evaluate(() => window.__perf);
  const finalUrl = page.url();
  await context.close();
  const after = raw.tasks.filter((task) => task.start >= raw.fcp);
  return {
    url: finalUrl,
    lcp: raw.lcp,
    lcpNode: raw.lcpNode,
    fcp: raw.fcp,
    cls: cumulativeShift(raw.shifts),
    shifts: raw.shifts,
    tbt: after.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0),
    longest: Math.max(0, ...raw.tasks.map((task) => task.duration)),
    transfer,
  };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const kb = (bytes) => `${Math.round(bytes / 1024)}`;

const browser = await chromium.launch();
const rows = [];
let failed = false;
try {
  const state = PAGES.some((page) => page.signedIn) ? await signedInState(browser) : undefined;
  for (const target of PAGES) {
    for (const profileName of Object.keys(PROFILES)) {
      const runs = [];
      for (let run = 0; run < RUNS; run++)
        runs.push(await measure(browser, target, profileName, state));
      const pick = (key) => median(runs.map((run) => run[key]));
      const row = {
        page: target.name,
        profile: profileName,
        lcp: pick('lcp'),
        cls: pick('cls'),
        tbt: pick('tbt'),
        longest: pick('longest'),
        total: median(runs.map((run) => run.transfer.total)),
        script: median(runs.map((run) => run.transfer.script)),
      };
      rows.push(row);
      if (runs[0].url !== `${WEB}${target.path}`)
        row.page += ` (→ ${runs[0].url.replace(WEB, '')})`;
      const shifts = runs.flatMap((run) => run.shifts).filter((shift) => shift.value > 0.01);
      if (shifts.length) {
        console.log(
          `  ${target.name}/${profileName} shifts: ${shifts.map((shift) => `${shift.value.toFixed(3)}@${Math.round(shift.time)} ${shift.nodes.join(',')}`).join(' | ')}`,
        );
      }
      if (process.env.PERF_DETAIL) {
        const biggest = [...runs[0].transfer.scripts].sort((a, b) => b.bytes - a.bytes).slice(0, 8);
        const { document: html, font, image } = runs[0].transfer;
        console.log(
          `  ${target.name}/${profileName} LCP element ${runs[0].lcpNode}, FCP ${Math.round(runs[0].fcp)} ms; HTML ${kb(html)} KB, fonts ${kb(font)} KB, images ${kb(image)} KB`,
        );
        console.log(
          `  ${target.name}/${profileName} scripts: ${biggest.map((script) => `${script.url.split('/').pop()} ${kb(script.bytes)}KB`).join(', ')}`,
        );
      }
      console.log(
        `${row.page.padEnd(16)} ${profileName.padEnd(8)} LCP ${Math.round(row.lcp)} ms  CLS ${row.cls.toFixed(3)}  TBT ${Math.round(row.tbt)} ms  longest ${Math.round(row.longest)} ms  ${kb(row.total)} KB (JS ${kb(row.script)} KB)`,
      );
      if (profileName === 'phone' && row.lcp > 2500) failed = true;
      if (row.cls >= 0.1) failed = true;
    }
  }
} finally {
  await browser.close();
  for (const child of children) child.kill();
}

console.log(
  '\n| Page | Profile | LCP (ms) | CLS | TBT (ms) | Longest task (ms) | Transfer (KB) | JS (KB) |',
);
console.log('|---|---|---|---|---|---|---|---|');
for (const row of rows) {
  console.log(
    `| ${row.page} | ${row.profile} | ${Math.round(row.lcp)} | ${row.cls.toFixed(3)} | ${Math.round(row.tbt)} | ${Math.round(row.longest)} | ${kb(row.total)} | ${kb(row.script)} |`,
  );
}
if (failed) {
  console.log('\nOver a target: LCP 2.5 s on the phone, CLS 0.1.');
  process.exitCode = 1;
}
