/* global document, getComputedStyle */
// The first real journey, end to end: a real browser against the real web app, the real API, PostgreSQL and
// Mailpit (no stand-ins). Four runs at once, one per width x language:
//
//   desktop (1440x900) and phone (390x844)  x  English and Portuguese
//
// sign up in the language detected from the browser -> confirm through the Mailpit API -> log in -> change currency
// and language in the settings -> create a trip -> reload and see it persisted -> switch language back without
// losing the trip -> theme on the first paint with JavaScript off. Axe checks every page visited, and a
// keyboard-only pass signs in and creates a trip.
// Then `workspace.mjs` runs the non-map path, the trip workspace and the budget on fresh accounts (#197), and
// `offline.mjs` reads a trip without a connection (ADR-0027).
//
// Needs: PostgreSQL migrated and Mailpit up (`pnpm services:up`, `pnpm --filter @globetrot/db migrate`) and the
// built apps (`pnpm turbo run build --filter=@globetrot/web --filter=@globetrot/api`). Then:
//
//   pnpm --filter @globetrot/web test:e2e
//
// The script starts the API and the web app itself (E2E_NO_SPAWN=1 uses ones already running at E2E_WEB). It
// needs no secrets and calls nothing outside this machine. Every account uses a unique email made at run time.
import AxeBuilder from '@axe-core/playwright';
import { spawn } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import en from '../../../packages/i18n/messages/en.json' with { type: 'json' };
import ptBR from '../../../packages/i18n/messages/pt-BR.json' with { type: 'json' };
import { offlineJourney } from './offline.mjs';
import { workspaceJourney } from './workspace.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const repoRoot = resolve(webRoot, '../..');
const CATALOGS = { en, 'pt-BR': ptBR };
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3000);
const API_PORT = Number(process.env.E2E_API_PORT ?? 4000);
const WEB = process.env.E2E_WEB ?? `http://localhost:${WEB_PORT}`;
const MAIL = process.env.E2E_MAIL ?? 'http://localhost:8025';
const PASSWORD = 'correct horse battery staple';
const RUN = Date.now().toString(36);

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

if (!process.env.E2E_NO_SPAWN) {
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
  if (existsSync(resolve(webRoot, 'public'))) {
    cpSync(resolve(webRoot, 'public'), resolve(standalone, 'public'), { recursive: true });
  }
  const api = `http://localhost:${API_PORT}`;
  start('node', [apiEntry], {
    cwd: repoRoot,
    env: {
      ...process.env,
      API_PORT: String(API_PORT),
      BETTER_AUTH_URL: WEB,
      SMTP_HOST: process.env.SMTP_HOST ?? 'localhost',
      SMTP_PORT: process.env.SMTP_PORT ?? '1025',
      EMAIL_FROM: process.env.EMAIL_FROM ?? 'Globetrot <hello@globetrot.local>',
      // Several accounts sign in from one address within a minute: lift the per-address limits for this run.
      AUTH_SIGN_IN_ATTEMPTS_PER_MINUTE: '500',
      AUTH_SIGN_UP_ATTEMPTS_PER_MINUTE: '500',
      AUTH_EMAIL_REQUESTS_PER_MINUTE: '500',
      EMAIL_COOLDOWN_SECONDS: '1',
      // No calls out to Wikipedia for recommended places (ADR-0038): the run stays offline and steady.
      WIKIPEDIA_PLACES: 'off',
    },
  });
  start('node', ['server.js'], {
    cwd: standalone,
    env: {
      ...process.env,
      PORT: String(WEB_PORT),
      HOSTNAME: '0.0.0.0',
      API_INTERNAL_URL: api,
      NODE_ENV: 'production',
    },
  });
  await waitFor(`${api}/health`, 'The API');
  await waitFor(`${WEB}/login`, 'The web app');
}

const failures = [];
const note = (message) => failures.push(message);

/** The link in the newest mail sent to `address`, read through Mailpit's HTTP API. */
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

const other = (locale) => (locale === 'en' ? 'pt-BR' : 'en');

/** One whole journey, in one language at one width. Throws at the first step that cannot continue. */
async function journey(browser, { width, height, locale }) {
  const tag = `${width}px/${locale}`;
  const copy = CATALOGS[locale];
  const email = `e2e-${RUN}-${width}-${locale.toLowerCase()}@example.com`;
  // No language cookie: like a first visit, the pages follow the browser's language (`locale` sets its
  // Accept-Language), and the account made from them must get that language too.
  const context = await browser.newContext({ viewport: { width, height }, locale });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  // A change that earns readiness stamps (the first stops on the board, say) celebrates them over the screen, one
  // after another, as a person would see them; like a person, the journey continues past each one.
  const stampCelebration = page.getByRole('dialog', {
    name: copy.listsPage.celebrationTitle,
    exact: true,
  });
  await page.addLocatorHandler(stampCelebration, async (dialog) => {
    const next = dialog.getByRole('button', { name: copy.listsPage.continue });
    for (let shown = 0; shown < 9 && (await dialog.isVisible()); shown++) await next.click();
  });

  /** Opens a page and waits until it has hydrated (a click before that would submit a form natively). */
  async function go(path) {
    await page.goto(`${WEB}${path}`);
    await page.waitForLoadState('networkidle');
  }
  async function axe(label) {
    // Let entrance animations (a stamp dropping in) finish first, so contrast is measured on the settled screen.
    // Looping ones (Pip's idle bob) never finish and are left alone.
    await page.evaluate(() =>
      Promise.race([
        Promise.all(
          document
            .getAnimations()
            .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
            .map((animation) => animation.finished.catch(() => undefined)),
        ),
        new Promise((done) => setTimeout(done, 3000)),
      ]),
    );
    // Saving through a server action swaps the page's metadata: the title is missing for a moment. One that never
    // comes back still fails the check below.
    await page
      .waitForFunction(() => document.title !== '', null, { timeout: 5_000 })
      .catch(() => undefined);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    for (const violation of results.violations) {
      note(
        `${tag} axe on ${label}: ${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(' | ')})`,
      );
    }
  }
  const expect = (condition, message) => {
    if (!condition) note(`${tag}: ${message}`);
  };
  const choose = async (label, optionPattern) => {
    await page
      .getByRole('button', { name: new RegExp(label) })
      .first()
      .click();
    await page.getByRole('option', { name: optionPattern }).first().click();
  };

  try {
    // ---- sign up and confirm the email, in the language detected from the browser (nothing chosen, nothing stored)
    await go('/signup');
    expect(
      (await page.locator('html').getAttribute('lang')) === locale,
      `the sign-up page does not follow a ${locale} browser`,
    );
    expect(
      !(await context.cookies(WEB)).some((cookie) => cookie.name === 'globetrot_locale'),
      'the detected language was stored as a choice',
    );
    await axe('sign-up');
    await page.getByLabel(copy.auth.firstName, { exact: true }).fill('Ana');
    await page.getByLabel(copy.auth.email, { exact: true }).fill(email);
    await page.getByLabel(copy.auth.password, { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: copy.auth.signup.submit, exact: true }).click();
    await page
      .getByRole('heading', { name: copy.auth.signup.sentTitle })
      .waitFor({ timeout: 20_000 });
    await axe('check your inbox');
    await page.goto(await mailLink(email));
    await page.waitForLoadState('networkidle');

    // ---- the account was made in this language (the API detected it from the same browser at sign-up)
    await go('/settings');
    await axe('settings');
    expect(
      (await page.locator('html').getAttribute('lang')) === locale,
      `the account does not use ${locale} after sign-up`,
    );

    // ---- change currency and language in the settings, and see both stay
    const settings = copy.settings;
    await choose(settings.currency, /^EUR\b/);
    await choose(settings.language, new RegExp(other(locale) === 'en' ? 'English' : 'Português'));
    await page.getByRole('button', { name: settings.save, exact: true }).click();
    await page.waitForURL(/status=saved/, { timeout: 15_000 });
    expect(
      (await page.locator('html').getAttribute('lang')) === other(locale),
      'the saved language did not apply to the page',
    );
    await page.reload();
    await page.waitForLoadState('networkidle');
    const newCopy = CATALOGS[other(locale)].settings;
    expect(
      (
        await page
          .getByRole('button', { name: new RegExp(newCopy.currency) })
          .first()
          .innerText()
      ).includes('EUR'),
      'the saved currency is not there after a reload',
    );
    await axe('settings in the other language');

    // ---- create a trip, reload, see it persisted
    await go('/app/trips');
    await axe('trips (empty)');
    await page.locator('main summary').first().click();
    await page.locator('form#create-trip-form-body input[name=title]').fill('Japan 2027');
    await axe('create trip form');
    await page.locator('form#create-trip-form-body button[type=submit]').click();
    await page.waitForURL(/\/app\/trips\/[0-9a-f-]{36}/, { timeout: 15_000 });
    await page.waitForLoadState('networkidle');
    const tripUrl = page.url();
    await axe('trip overview');
    await page.reload();
    expect(
      (await page.getByText('Japan 2027').count()) >= 1,
      'the trip is not there after a reload',
    );
    await go('/app/trips');
    expect((await page.getByText('Japan 2027').count()) >= 1, 'the trip is not in the list');
    await axe('trips');
    // ---- back to the first language: the trip is still there
    await go('/settings');
    await choose(newCopy.language, new RegExp(locale === 'en' ? 'English' : 'Português'));
    await page.getByRole('button', { name: newCopy.save, exact: true }).click();
    await page.waitForURL(/status=saved/, { timeout: 15_000 });
    await go('/app/trips');
    expect(
      (await page.locator('html').getAttribute('lang')) === locale,
      'the language did not switch back',
    );
    expect(
      (await page.getByText('Japan 2027').count()) >= 1,
      'the trip was lost when the language changed',
    );

    // ---- the board opens: the route panel is headed by the trip
    const board = CATALOGS[locale].mapBoard;
    const stopsList = page.locator('section ol li');
    await go('/app/board');
    await axe('board');
    expect(
      (await page.getByRole('heading', { name: 'Japan 2027', level: 1 }).count()) === 1,
      'the board is not headed by the trip',
    );

    // ---- the route on the board is saved to the trip and is still there after a reload
    expect((await stopsList.count()) === 0, 'the board of a new trip is not empty');
    await page.getByRole('button', { name: board.japanRoute, exact: true }).click();
    await page.getByText(board.saved, { exact: true }).waitFor({ timeout: 15_000 });
    const stops = await stopsList.count();
    expect(stops > 1, 'the sample route did not put stops on the board');
    // reorder with the keyboard path, then undo it
    const firstName = async () => (await stopsList.first().locator('strong').innerText()).trim();
    const before = await firstName();
    await stopsList
      .first()
      .getByRole('button', { name: new RegExp(board.moveDown.replace('{place}', '.*')) })
      .click();
    expect((await firstName()) !== before, 'moving the first stop down did not reorder the route');
    await page.getByRole('button', { name: board.undo, exact: true }).first().click();
    expect((await firstName()) === before, 'undo did not restore the order');
    await page.getByText(board.saved, { exact: true }).waitFor({ timeout: 15_000 });
    // the first stop: one more night (the sample has 4 there), then a note and a to-do in its card
    await stopsList.first().getByRole('button').nth(1).click();
    const moreNights = new RegExp(board.nightsMore.replace('{place}', '.*'));
    await page.getByRole('button', { name: moreNights }).click();
    const kit = page.getByRole('group', { name: board.kitGroup, exact: true });
    await kit.getByRole('button', { name: new RegExp(board.card.tabs.notes) }).click();
    await page.getByLabel(board.card.notesLabel, { exact: true }).fill('Ramen in Shinjuku');
    await page.getByLabel(board.card.notesLabel, { exact: true }).press('Tab');
    await page.getByRole('tab', { name: new RegExp(board.card.tabs.todos) }).click();
    await page.getByPlaceholder(board.card.addTodo).fill('Buy a Suica card');
    await page.getByPlaceholder(board.card.addTodo).press('Enter');
    await axe('board (pin card)');
    await page.keyboard.press('Escape');
    await page.getByText(board.saved, { exact: true }).waitFor({ timeout: 15_000 });
    // marking it visited stamps the commemorative visa of Japan, celebrated once
    await page.getByRole('button', { name: board.markVisited, exact: true }).click();
    const visaDialog = page.getByRole('dialog', { name: board.visa.title });
    await visaDialog.waitFor({ timeout: 15_000 });
    await axe('board (visa stamped)');
    await visaDialog.getByRole('button', { name: board.visa.continue, exact: true }).click();
    await page.reload();
    await page.waitForLoadState('networkidle');
    await stopsList.first().getByRole('button').nth(1).click();
    expect(
      (await page.getByRole('button', { name: board.visitedUndo, exact: true }).count()) === 1,
      'the visited stop is not saved',
    );
    await page
      .getByRole('group', { name: board.kitGroup, exact: true })
      .getByRole('button', { name: new RegExp(board.card.tabs.notes) })
      .click();
    expect(
      (await page.getByLabel(board.card.notesLabel, { exact: true }).inputValue()) ===
        'Ramen in Shinjuku',
      'the note on the stop is not saved',
    );
    await page.getByRole('tab', { name: new RegExp(board.card.tabs.todos) }).click();
    expect(
      (await page.getByText('Buy a Suica card', { exact: true }).count()) === 1,
      'the to-do on the stop is not saved',
    );
    await page.keyboard.press('Escape');
    // ---- a connection between two stops (ADR-0041): a link from the first stop to the last, saved with the
    // route, still there after a reload and listed in words under the stops
    const linkCopy = board.connections;
    const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key]);
    await page.getByRole('button', { name: linkCopy.add, exact: true }).click();
    await page.getByLabel(linkCopy.to, { exact: true }).selectOption({ label: board.places.osaka });
    await page.getByRole('radio', { name: linkCopy.kinds.custom, exact: true }).check();
    await page.getByLabel(linkCopy.label, { exact: true }).fill('Fly home');
    await axe('board (drawing a connection)');
    await page.getByRole('button', { name: linkCopy.save, exact: true }).click();
    await page.getByText(board.saved, { exact: true }).waitFor({ timeout: 15_000 });
    await page.reload();
    await page.waitForLoadState('networkidle');
    const link = { kind: linkCopy.kinds.custom, from: board.places.tokyo, to: board.places.osaka };
    expect(
      (await page
        .getByRole('button', { name: fill(linkCopy.openAria, link), exact: true })
        .count()) === 1,
      'the connection drawn on the board is not saved',
    );
    const daysCopy = CATALOGS[locale].daysPage;
    // The days live in the trip's document now (the trip workspace), with a sidebar link into each one.
    const workspaceCopy = CATALOGS[locale].workspace;
    await go('/app/trip');
    await axe('trip workspace');
    if (width >= 720) {
      const sidebar = page.getByRole('navigation', { name: workspaceCopy.sidebarLabel });
      const showDays = sidebar.getByRole('button', { name: workspaceCopy.daysShow, exact: true });
      const hideDays = sidebar.getByRole('button', { name: workspaceCopy.daysHide, exact: true });
      const dayLink = sidebar.locator('a[href="/app/trip#day-2"]');
      // The itinerary's days start folded behind the chevron beside "Itinerary", for every trip.
      expect(
        (await showDays.getAttribute('aria-expanded')) === 'false',
        'the itinerary does not start folded',
      );
      expect(!(await dayLink.isVisible()), 'the folded itinerary shows its days');
      await showDays.click();
      await dayLink.click();
      await page.waitForURL((url) => url.hash === '#day-2');
      // Folded by pointer, opened again from the keyboard, and the choice survives a reload.
      await hideDays.click();
      expect(!(await dayLink.isVisible()), 'folding the itinerary leaves its days on screen');
      await showDays.focus();
      await page.keyboard.press('Enter');
      expect(await dayLink.isVisible(), 'the itinerary’s days do not open again from the keyboard');
      await page.reload();
      await page.waitForLoadState('networkidle');
      // The saved state is read after hydration (the server renders the default), so give it a moment.
      const shown = (locator) =>
        locator
          .waitFor({ state: 'visible', timeout: 5_000 })
          .then(() => true)
          .catch(() => false);
      expect(await shown(dayLink), 'the open itinerary is not remembered after a reload');

      // The panel button folds the whole drawer to the 56px rail and opens it again, remembered on the device.
      // Beside the map (from 1100 px) it is the one arrow that shows the map alone: the page folds away with it.
      const besideMap = width >= 1100;
      const collapse = page.getByRole('button', {
        name: besideMap ? workspaceCopy.mapOnly : workspaceCopy.sidebarHide,
        exact: true,
      });
      const reopen = page.getByRole('button', {
        name: besideMap ? workspaceCopy.panelsShow : workspaceCopy.sidebarShow,
        exact: true,
      });
      const pageTitle = page.getByRole('heading', { level: 1 }).first();
      // The drawer holds the panel that holds the nav. Folded, the nav stays in the DOM but hidden, and role
      // queries skip hidden elements, so the drawer is found through the nav including hidden ones.
      const drawer = page
        .getByRole('navigation', { name: workspaceCopy.sidebarLabel, includeHidden: true })
        .locator('xpath=../..');
      const firstColumn = () =>
        drawer.evaluate(
          (element) => getComputedStyle(element.parentElement).gridTemplateColumns.split(' ')[0],
        );
      // One full-map action. It follows the map pane on wide screens and lives in the drawer on tablets.
      const expand = { name: workspaceCopy.expandMap, exact: true };
      const mapHost = besideMap
        ? page.getByRole('region', { name: workspaceCopy.mapRegion, exact: true })
        : drawer;
      await mapHost.getByRole('link', expand).waitFor({ state: 'visible', timeout: 10000 });
      expect(
        (await page.getByRole('link', expand).count()) === 1,
        'expected a single visible "Expand map" action',
      );
      expect(
        (await mapHost.getByRole('link', expand).getAttribute('href')) === '/app/board',
        '"Expand map" does not open the full map',
      );
      expect(
        (await sidebar
          .getByRole('link', { name: workspaceCopy.expandMap, exact: true })
          .count()) === 0,
        '"Expand map" is still one of the sections',
      );
      const openColumn = await firstColumn();
      await collapse.click();
      await reopen.waitFor({ timeout: 5_000 });
      expect(
        (await firstColumn()) === '56px',
        `the folded panel is ${await firstColumn()} wide, not 56px`,
      );
      expect(!(await sidebar.isVisible()), 'the folded panel still shows the sections');
      expect(
        (await pageTitle.isVisible()) === !besideMap,
        besideMap ? 'the map alone still shows the page' : 'folding the panel hid the page',
      );
      expect(
        await reopen.evaluate((element) => element === document.activeElement),
        'focus left the panel button after folding',
      );
      await page.reload();
      await page.waitForLoadState('networkidle');
      expect(
        (await shown(reopen)) && (await firstColumn()) === '56px' && !(await sidebar.isVisible()),
        'the folded panel did not stay folded after a reload',
      );
      await reopen.click();
      await collapse.waitFor({ timeout: 5_000 });
      expect(
        (await firstColumn()) === openColumn,
        `the panel did not open back to ${openColumn} (${await firstColumn()})`,
      );
      expect(await sidebar.isVisible(), 'the reopened panel does not show the sections');
      expect(await pageTitle.isVisible(), 'the page did not come back with the panel');
    } else {
      // A phone has the sections as a jump bar and the map one tap away.
      expect(
        (await page.getByRole('navigation', { name: workspaceCopy.jumpLabel }).count()) === 1,
        'the phone has no jump bar in the trip workspace',
      );
      expect(
        (await page.getByRole('link', { name: workspaceCopy.openMap, exact: true }).count()) === 1,
        'the phone has no button to open the map',
      );
    }
    expect(
      (await page
        .getByRole('heading', { name: daysCopy.dayLabel.replace('{index}', '5'), exact: true })
        .count()) === 1,
      'the five nights at the first stop are not five days in the itinerary',
    );
    // A place: saved to "No day", moved to day 2 with the keyboard path, still there after a reload.
    // An empty plan begins in one panel: its button says "add another place" next to the ideas (or "add the
    // first place" without ideas); once there are places, the header's "add place" takes over.
    const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await page
      .getByRole('button', {
        name: new RegExp(
          [daysCopy.addPlace, daysCopy.startOwn, daysCopy.startCta].map(escape).join('|'),
        ),
      })
      .first()
      .click();
    await page.locator('#place-name').fill('Senso-ji');
    await axe('days (add place)');
    await page.getByRole('button', { name: daysCopy.fSubmit, exact: true }).click();
    const moveSenso = page.getByLabel(daysCopy.moveLabel.replace('{name}', 'Senso-ji'));
    await moveSenso.waitFor({ timeout: 15_000 });
    await moveSenso.selectOption('2');
    await page
      .getByRole('button', { name: daysCopy.undo, exact: true })
      .waitFor({ timeout: 15_000 });
    await page.reload();
    await page.waitForLoadState('networkidle');
    expect(
      (await page.getByLabel(daysCopy.moveLabel.replace('{name}', 'Senso-ji')).inputValue()) ===
        '2',
      'the place moved to day 2 is not on day 2 after a reload',
    );
    await axe('days (with a place)');
    await go('/app/board');
    expect((await stopsList.count()) === stops, 'the saved route is not the same after a reload');
    await page.getByRole('button', { name: board.clearRoute, exact: true }).click();
    await page.getByText(board.saved, { exact: true }).waitFor({ timeout: 15_000 });
    await page.reload();
    await page.waitForLoadState('networkidle');
    expect((await stopsList.count()) === 0, 'clearing the route did not stick after a reload');

    // ---- a cost and savings: the budget answers "can I afford it, and when?" and keeps it after a reload
    const budgetCopy = CATALOGS[locale].budgetPage;
    await go('/app/budget');
    await axe('budget (empty)');
    await page.getByRole('button', { name: budgetCopy.addExpense }).first().click();
    await page.locator('#expense-description').fill('Flights to Tokyo');
    await page.locator('#expense-amount').fill('1200');
    await page.locator('#expense-currency').selectOption('USD');
    await page.locator('#expense-rate').fill('0.9');
    await axe('budget (add expense drawer)');
    await page.getByRole('button', { name: budgetCopy.submit, exact: true }).click();
    await page.getByText(budgetCopy.added, { exact: true }).waitFor({ timeout: 15_000 });
    await page.getByText('Flights to Tokyo').waitFor({ timeout: 15_000 });
    expect((await page.getByText('Flights to Tokyo').count()) === 1, 'the cost is not in the list');
    await page.locator('#budget-saved').fill('300');
    await page.locator('#budget-monthly').fill('200');
    // The whole text: the stamp "First 10% saved" is read out in a status too, and may come at the same moment.
    await page.getByText(`✓ ${budgetCopy.saved}`, { exact: true }).waitFor({ timeout: 15_000 });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await axe('budget');
    // The savings chart in the answer card. The money panel above it adds its own chart figures, so count only
    // this one.
    expect(
      (await page.locator('figure[aria-labelledby="chart-label"]').count()) === 1,
      'the budget has no savings chart once there is a cost',
    );
    expect(
      (await page.getByText('Flights to Tokyo').count()) === 1,
      'the cost is gone after a reload',
    );
    expect(
      (await page.locator('#budget-saved').inputValue()).startsWith('300'),
      'what was saved is gone after a reload',
    );
    expect(
      (await page.getByText(/1[.,]?080/).count()) >= 1,
      'the converted amount (1200 USD at 0.9) is not on the page',
    );
    await page
      .getByRole('button', {
        name: budgetCopy.removeExpense.replace('{description}', 'Flights to Tokyo'),
      })
      .click();
    await page
      .getByText(budgetCopy.removed.replace('{description}', 'Flights to Tokyo'), { exact: true })
      .waitFor({ timeout: 15_000 });

    // ---- an example trip from the landing: copy it, and its route is on the board
    const exampleCopy = CATALOGS[locale].tripWorkspace.example;
    await go('/app/trips?example=portugal');
    await axe('trips (example)');
    await page.getByRole('button', { name: exampleCopy.copy, exact: true }).click();
    await page.waitForURL(/\/app\/board$/, { timeout: 15_000 });
    await page.waitForLoadState('networkidle');
    // the board renders after the client navigation settles: wait for the route rather than read it once
    const copied = await page
      .waitForFunction(() => document.querySelectorAll('section ol li').length === 4, null, {
        timeout: 15_000,
      })
      .then(() => true)
      .catch(() => false);
    expect(
      copied,
      `the copied example shows ${await page.locator('section ol li').count()} stops on the board, not 4`,
    );
    expect(
      (await page.getByText(exampleCopy.trips.portugal).count()) >= 1,
      'the copied trip is not the current trip',
    );

    // ---- the plan built on the landing becomes a trip after sign-up (/app/start), no onboarding to answer
    const planDraft = {
      cost: '1660',
      saved: '0',
      monthly: '300',
      currency: 'USD',
      suggestion: { destination: 'japan', likes: ['food'], days: 12, comfort: 'budget' },
    };
    await context.addCookies([
      {
        name: 'globetrot.plan_draft',
        value: encodeURIComponent(JSON.stringify(planDraft)),
        url: WEB,
      },
    ]);
    await go('/app/start');
    // It opens on the trip's page, with nothing celebrated over it: the total and the month come first.
    await page.waitForURL(/\/app\/trip$/, { timeout: 15_000 });
    expect(
      !(await context.cookies()).some((cookie) => cookie.name === 'globetrot.stamps_earned'),
      "the landing plan's first stamps are handed over to be celebrated",
    );
    await go('/app/board');
    const planned = await page
      .waitForFunction(() => document.querySelectorAll('section ol li').length === 4, null, {
        timeout: 15_000,
      })
      .then(() => true)
      .catch(() => false);
    expect(
      planned,
      `the trip from the landing's plan shows ${await page.locator('section ol li').count()} stops, not 4`,
    );
    expect(
      !(await context.cookies()).some((cookie) => cookie.name === 'globetrot.plan_draft'),
      'the plan draft is still kept after it became a trip',
    );

    // ---- checklists: start from the suggested list, check an item, see the stamp count move, remove one
    const listsCopy = CATALOGS[locale].listsPage;
    await go('/app/plan');
    await axe('plan & credits');
    expect(
      (await page.getByRole('meter').count()) === 1,
      'the plan page shows the Pip credits meter',
    );
    expect(
      (await page.getByText(CATALOGS[locale].plans.explorer.name, { exact: true }).count()) >= 1,
      'the plan page offers Explorer',
    );
    // From here the journey looks at the lists' celebration itself, so it no longer steps past it.
    await page.removeLocatorHandler(stampCelebration);
    await go('/app/lists');
    await axe('lists (empty)');
    await page.getByRole('button', { name: listsCopy.startButton, exact: true }).click();
    const boxes = page.getByRole('checkbox');
    await boxes.first().waitFor({ timeout: 15_000 });
    const total = await boxes.count();
    expect(total >= 10, 'the suggested list did not add its items');
    // Checking every document earns "Documents checked": the celebration says so.
    const documents = page.locator(
      'section[aria-labelledby="group-documents"] input[type=checkbox]',
    );
    const documentCount = await documents.count();
    for (let index = 0; index < documentCount; index++) {
      await documents.nth(index).check();
      await page.waitForFunction(
        (n) =>
          document.querySelectorAll(
            'section[aria-labelledby="group-documents"] input[type=checkbox]:checked',
          ).length >= n,
        index + 1,
        { timeout: 15_000 },
      );
    }
    const celebration = page.getByRole('dialog');
    await celebration.waitFor({ timeout: 15_000 });
    await axe('lists (stamp celebration)');
    await page.getByRole('button', { name: listsCopy.seePassport, exact: true }).click();
    await page
      .getByRole('tab', { name: listsCopy.tabPassport, selected: true })
      .waitFor({ timeout: 15_000 });
    await axe('lists (passport tab)');
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.getByRole('tab', { name: listsCopy.tabLists }).click();
    await axe('lists');
    expect(
      (await page.locator('input[type=checkbox]:checked').count()) === documentCount,
      'the checked items are not saved after a reload',
    );
    await page
      .getByRole('button', { name: new RegExp(listsCopy.removeItem.replace('{label}', '.*')) })
      .first()
      .click();
    await page.waitForFunction(
      (n) => document.querySelectorAll('input[type=checkbox]').length === n - 1,
      total,
      { timeout: 15_000 },
    );

    // ---- theme and motion: they apply at once, save themselves, survive a reload, go back when the save fails,
    // and "Match my device" follows the device
    const drawn = (name) => page.evaluate((key) => document.documentElement.dataset[key], name);
    const pageBackground = () =>
      page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const radio = (group, name) =>
      page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true });
    // Picking saves at once: a server action, so a POST to the settings page.
    let appearanceSave = Promise.resolve();
    const pick = async (group, name) => {
      appearanceSave = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/settings',
        { timeout: 15_000 },
      );
      await radio(group, name).check({ force: true });
    };
    const saved = async (message) => {
      await appearanceSave;
      await page.getByRole('status').filter({ hasText: message }).waitFor({ timeout: 15_000 });
    };
    const reload = async () => {
      await page.reload();
      await page.waitForLoadState('networkidle');
    };
    const s = copy.settings;
    await page.emulateMedia({ colorScheme: 'dark' });
    await go('/settings');
    if (!(await radio(s.theme, s.themeSystem).isChecked())) {
      await pick(s.theme, s.themeSystem);
      await saved(s.themeSaved);
    }
    // The state the owner hit: "Match my device" on a dark device, freshly loaded, so the head script drew red-eye.
    await reload();
    expect((await drawn('theme')) === 'red-eye', '"Match my device" is not dark on a dark device');
    await axe('settings (red-eye, from the device)');
    await pick(s.theme, s.themeDay);
    expect(
      (await drawn('theme')) === 'day',
      'picking Day does not switch to the light theme at once',
    );
    expect(
      (await pageBackground()) === 'rgb(243, 244, 245)',
      `the page is not the light grey after picking Day (${await pageBackground()})`,
    );
    await saved(s.themeSaved);
    await axe('settings (day)');
    await reload();
    expect((await drawn('theme')) === 'day', 'Day is not kept after a reload');
    expect(
      await radio(s.theme, s.themeDay).isChecked(),
      'the control does not show Day after a reload',
    );
    await pick(s.theme, s.themeRedEye);
    expect((await drawn('theme')) === 'red-eye', 'picking Red-eye does not switch at once');
    await saved(s.themeSaved);
    await reload();
    expect((await drawn('theme')) === 'red-eye', 'Red-eye is not kept after a reload');

    // A save that cannot reach the server: the page and the control go back to Red-eye.
    const refuse = (route) =>
      route.request().method() === 'POST' ? route.abort() : route.continue();
    await page.route('**/settings', refuse);
    // A click, not `check()`: the control shows Day, then goes back to Red-eye as soon as the refused save
    // answers. When that comes back first, `check()` reads "not checked" and fails although the page did right.
    await radio(s.theme, s.themeDay).click({ force: true });
    await page
      .getByRole('status')
      .filter({ hasText: s.themeSaveFailed })
      .waitFor({ timeout: 15_000 });
    await page.unroute('**/settings', refuse);
    expect((await drawn('theme')) === 'red-eye', 'a failed save left the page in the new theme');
    expect(
      await radio(s.theme, s.themeRedEye).isChecked(),
      'a failed save left the control on the new theme',
    );

    await pick(s.theme, s.themeSystem);
    expect(
      (await drawn('theme')) === 'red-eye',
      '"Match my device" does not follow a dark device at once',
    );
    await saved(s.themeSaved);
    await page.emulateMedia({ colorScheme: 'light' });
    await page
      .waitForFunction(() => document.documentElement.dataset.theme === 'day', null, {
        timeout: 5_000,
      })
      .catch(() => undefined);
    expect(
      (await drawn('theme')) === 'day',
      '"Match my device" does not follow the device back to light',
    );
    await page.emulateMedia({ colorScheme: null });

    // Motion saves itself the same way.
    await pick(s.motion, s.motionReduced);
    expect((await drawn('motion')) === 'reduced', 'picking Reduced motion does not apply at once');
    await saved(s.motionSaved);
    await reload();
    expect((await drawn('motion')) === 'reduced', 'Reduced motion is not kept after a reload');
    await pick(s.motion, s.motionFull);
    await saved(s.motionSaved);

    // ---- theme on the first paint: choose red-eye, then load with JavaScript off
    await go('/settings');
    await page
      .getByRole('radiogroup', { name: copy.settings.theme })
      .getByRole('radio', { name: copy.settings.themeRedEye })
      .check({ force: true });
    await page.getByRole('button', { name: copy.settings.save, exact: true }).click();
    await page.waitForURL(/status=saved/, { timeout: 15_000 });
    const cookies = await context.cookies();
    const plain = await browser.newContext({
      viewport: { width, height },
      javaScriptEnabled: false,
    });
    await plain.addCookies(cookies);
    const bare = await plain.newPage();
    await bare.goto(`${WEB}/app/trips`);
    expect(
      (await bare.evaluate(() => document.documentElement.dataset.theme)) === 'red-eye',
      'the saved theme is not in the first HTML (flash)',
    );
    await plain.close();

    // ---- keyboard only: sign out (drop the session), sign in, create another trip
    await context.clearCookies({ name: /session_token/ });
    await go(`/login`);
    await page.getByLabel(copy.auth.email, { exact: true }).focus();
    await page.keyboard.type(email);
    await page.keyboard.press('Tab');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/app/, { timeout: 15_000 });
    await go('/app/trips');
    await page.locator('main summary').first().focus();
    await page.keyboard.press('Enter');
    await page.locator('form#create-trip-form-body input[name=title]').focus();
    await page.keyboard.type('Peru 2028');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/app\/trips\/[0-9a-f-]{36}/, { timeout: 15_000 });
    expect(page.url() !== tripUrl, 'the keyboard-created trip is the same as the first');
    await go('/app/trips');
    expect(
      (await page.getByText('Peru 2028').count()) >= 1,
      'the keyboard-created trip is not in the list',
    );

    for (const problem of problems) note(`${tag}: ${problem}`);
  } catch (error) {
    note(`${tag}: stopped: ${error.message.split('\n')[0]} (at ${page.url()})`);
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  const runs = [];
  for (const locale of ['en', 'pt-BR']) {
    runs.push({ width: 1440, height: 900, locale }, { width: 390, height: 844, locale });
  }
  // E2E_ONLY=workspace or E2E_ONLY=offline runs only that one (a faster local loop).
  const only = process.env.E2E_ONLY;
  if (!only) await Promise.all(runs.map((run) => journey(browser, run)));
  // Then the trip workspace, the budget and the non-map path (#197), on fresh accounts at the same sizes.
  const shared = { WEB, CATALOGS, PASSWORD, RUN, mailLink, note };
  if (only !== 'offline')
    await Promise.all(runs.map((run) => workspaceJourney(browser, run, shared)));
  // Last, the trip without a connection, on a phone.
  if (only !== 'workspace')
    await offlineJourney(browser, { width: 390, height: 844, locale: 'pt-BR' }, shared);
} finally {
  await browser.close();
  for (const child of children) child.kill();
}

if (failures.length > 0) {
  console.error(`${failures.length} problem(s) in the journey:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  if (log) console.error(`\nServer log (tail):\n${log.slice(-1200)}`);
  process.exitCode = 1;
} else {
  console.log(
    'Journey OK: sign up, confirm, log in, settings, trip, persisted, language switch, theme first paint, keyboard; then the non-map path, the trip workspace and the budget (desktop and phone, en and pt-BR), axe clean; and the trip without a connection (phone).',
  );
}
