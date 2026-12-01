/* global document */
// The screens people pay for, end to end (#197): the trip workspace, the budget and the non-map path. Run by
// `journey.mjs` (it starts the servers) after the first journey, with a fresh account per width x language:
//
//   desktop (1440x900) and phone (390x844)  x  English and Portuguese
//
// 1. Non-map path: on the board, add two stops through the place search and the route panel's "Add a stop", by
//    keyboard only, never touching the map; they are saved and listed in the trip's document.
// 2. Trip workspace (`/app/trip`): add two places, put them on a day, move one to another day with the keyboard
//    ("Move to"), undo it, and see the order survive a reload.
// 3. Budget: add a cost and watch the savings answer change: no costs -> set a monthly amount -> "yes, by ..." (the
//    slider moved by keyboard) -> "you already have enough", kept after a reload.
//
// Axe runs on every state in both themes (day and red-eye, switched through the device's colour scheme, which a new
// account follows). The countries come from the board's own list, so no place provider is needed.
import AxeBuilder from '@axe-core/playwright';

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A catalog message with its `{placeholders}` filled in. */
const format = (template, values) =>
  template.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? String(values[key]) : whole));
/** A catalog message as a pattern: its placeholders match anything. */
const shaped = (template) =>
  new RegExp(
    template
      .split(/\{\w+\}/)
      .map(escape)
      .join('.+'),
  );

/** Two countries in the person's language, found by the board's country search with no place provider. */
const COUNTRIES = { en: ['Portugal', 'Spain'], 'pt-BR': ['Portugal', 'Espanha'] };
const PLACES = ['Belém Tower', 'Alfama'];

/** One run of the three journeys, in one language at one width, on a new account. Never throws. */
export async function workspaceJourney(
  browser,
  { width, height, locale },
  { WEB, CATALOGS, PASSWORD, RUN, mailLink, note },
) {
  const tag = `${width}px/${locale} workspace`;
  const copy = CATALOGS[locale];
  const email = `e2e-${RUN}-ws-${width}-${locale.toLowerCase()}@example.com`;
  const context = await browser.newContext({
    viewport: { width, height },
    locale,
    colorScheme: 'light',
  });
  await context.addCookies([{ name: 'globetrot_locale', value: locale, url: WEB }]);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  // A stamp earned on the way is celebrated over the screen; like a person, the journey continues past it.
  const celebration = page.getByRole('dialog', {
    name: copy.listsPage.celebrationTitle,
    exact: true,
  });
  await page.addLocatorHandler(celebration, async (dialog) => {
    // One stamp after another when a change earned several.
    const next = dialog.getByRole('button', { name: copy.listsPage.continue });
    for (let shown = 0; shown < 9 && (await dialog.isVisible()); shown++) await next.click();
  });

  const expect = (condition, message) => {
    if (!condition) note(`${tag}: ${message}`);
  };
  /** Opens a page and waits until it has hydrated. */
  async function go(path) {
    await page.goto(`${WEB}${path}`);
    await page.waitForLoadState('networkidle');
  }
  async function reload() {
    await page.reload();
    await page.waitForLoadState('networkidle');
  }
  /** Waits for a condition in the page; false (not a throw) when it never comes. */
  const until = (predicate, argument, timeout = 15_000) =>
    page
      .waitForFunction(predicate, argument, { timeout })
      .then(() => true)
      .catch(() => false);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  /** The device asks for light or dark; the page (on "Match my device") follows it at once. */
  async function scheme(colorScheme) {
    await page.emulateMedia({ colorScheme });
    const wanted = colorScheme === 'dark' ? 'red-eye' : 'day';
    return until((name) => document.documentElement.dataset.theme === name, wanted, 5_000);
  }
  /** Axe on the screen as it stands, in the day theme and in red-eye. */
  async function axe(label) {
    for (const colorScheme of ['light', 'dark']) {
      if (!(await scheme(colorScheme))) {
        note(`${tag}: ${label} did not switch theme for axe (still ${await theme()})`);
        continue;
      }
      // Let entrance animations and the theme's colour transitions finish, so contrast is measured on the settled
      // screen. Looping ones (Pip's idle bob) never finish and are left alone.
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
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const drawn = colorScheme === 'dark' ? 'red-eye' : 'day';
      for (const violation of results.violations) {
        note(
          `${tag} axe on ${label} (${drawn}): ${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(' | ')})`,
        );
      }
    }
    await scheme('light');
  }
  /** Runs one journey; a failure is noted and the next journey still runs. */
  async function journey(name, steps) {
    try {
      await steps();
    } catch (error) {
      // The first line says what failed; Playwright's call log says what it was waiting for.
      const waiting = error.message.match(/waiting for (.+)/)?.[1];
      note(
        `${tag}: ${name} stopped: ${error.message.split('\n')[0]}${waiting ? ` (waiting for ${waiting})` : ''} (at ${page.url()})`,
      );
    }
  }
  /** The response of the next server action posted from this page (a save). */
  const nextSave = () =>
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === new URL(page.url()).pathname,
      { timeout: 15_000 },
    );

  try {
    // ---- a new account in this language, with one trip
    await go('/signup');
    await page.getByLabel(copy.auth.firstName, { exact: true }).fill('Bia');
    await page.getByLabel(copy.auth.email, { exact: true }).fill(email);
    await page.getByLabel(copy.auth.password, { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: copy.auth.signup.submit, exact: true }).click();
    await page
      .getByRole('heading', { name: copy.auth.signup.sentTitle })
      .waitFor({ timeout: 20_000 });
    await page.goto(await mailLink(email));
    await page.waitForLoadState('networkidle');
    await go('/app/trips');
    await page.locator('main summary').first().click();
    await page.locator('form#create-trip-form-body input[name=title]').fill('Iberia 2027');
    await page.locator('form#create-trip-form-body button[type=submit]').click();
    await page.waitForURL(/\/app\/trips\/[0-9a-f-]{36}/, { timeout: 15_000 });
    await page.waitForLoadState('networkidle');
  } catch (error) {
    note(`${tag}: sign-up stopped: ${error.message.split('\n')[0]} (at ${page.url()})`);
    await context.close();
    return;
  }

  const board = copy.mapBoard;
  const workspace = copy.workspace;
  const days = copy.daysPage;
  const [first, second] = COUNTRIES[locale];

  // ---- 1. the non-map path: stops added through the search and the route panel, by keyboard, map untouched
  await journey('the non-map path', async () => {
    await go('/app/board');
    await axe('board (empty)');
    const search = page.getByRole('searchbox', { name: board.search });
    const stop = (place, index) =>
      page.getByRole('button', { name: format(board.stopAria, { place, index }), exact: true });
    /** A picked result opens as the selected stop; "Route" goes back to the list (keyboard). */
    const backToRoute = async (check = false) => {
      const back = page.getByRole('button', { name: new RegExp(`${escape(board.back)}$`) });
      await back.waitFor({ timeout: 15_000 });
      if (check) await axe('board (stop detail)');
      await back.focus();
      await page.keyboard.press('Enter');
    };
    // The search box, typed into: the first result (the country) is added with Enter.
    await search.focus();
    await page.keyboard.type(first);
    await page
      .getByRole('button', { name: new RegExp(`^${escape(first)}`) })
      .first()
      .waitFor({ timeout: 15_000 });
    await axe('board (search results)');
    await page.keyboard.press('Enter');
    await backToRoute(true);
    await stop(first, 1).waitFor({ timeout: 15_000 });
    // The route panel's "Add a stop" takes the keyboard to the search box.
    await page.getByRole('button', { name: board.addStop, exact: true }).focus();
    await page.keyboard.press('Enter');
    expect(
      await search.evaluate((element) => element === document.activeElement),
      '"Add a stop" does not take the keyboard to the search box',
    );
    await page.keyboard.type(second);
    await page
      .getByRole('button', { name: new RegExp(`^${escape(second)}`) })
      .first()
      .waitFor({ timeout: 15_000 });
    await page.keyboard.press('Enter');
    await backToRoute();
    await stop(second, 2).waitFor({ timeout: 15_000 });
    await page.getByText(board.saved, { exact: true }).waitFor({ timeout: 15_000 });
    await axe('board (two stops)');
    await reload();
    expect(
      (await stop(first, 1).count()) === 1 && (await stop(second, 2).count()) === 1,
      'the stops added through the search are not saved in order',
    );
    // The trip's document lists them, in order.
    await go('/app/trip');
    // Each row is the stop's number (or photo), its name, then its country and nights.
    const listed = (await page.locator('#places ol li').allInnerTexts()).map((text) =>
      text.replace(/\s+/g, ' ').trim(),
    );
    expect(
      listed.length === 2 && listed[0].includes(first) && listed[1].includes(second),
      `the trip's places are not ${first} then ${second} (${listed.join(' / ')})`,
    );
  });

  // ---- 2. the trip workspace: places on a day, moved by keyboard, undone, kept after a reload
  await journey('the trip workspace', async () => {
    await go('/app/trip');
    await axe('trip workspace');
    const moveSelect = (name) => page.getByLabel(format(days.moveLabel, { name }), { exact: true });
    /** The places on a day ("No day" for null), in order, read from their "Move to" controls. */
    const onDay = (day) =>
      page
        .locator(
          `section[aria-labelledby="${day === null ? 'day-tray' : `day-${day}`}"] article select`,
        )
        .evaluateAll((selects) => selects.map((select) => select.getAttribute('aria-label')));
    const labels = (names) => names.map((name) => format(days.moveLabel, { name }));
    const order = async (day, names) =>
      until(
        ([selector, wanted]) =>
          JSON.stringify(
            [...document.querySelectorAll(selector)].map((select) =>
              select.getAttribute('aria-label'),
            ),
          ) === JSON.stringify(wanted),
        [
          `section[aria-labelledby="${day === null ? 'day-tray' : `day-${day}`}"] article select`,
          labels(names),
        ],
      );
    const add = new RegExp([days.addPlace, days.startOwn, days.startCta].map(escape).join('|'));
    for (const [index, name] of PLACES.entries()) {
      await page.getByRole('button', { name: add }).first().click();
      // The dialog opens on the name; Enter saves it to "No day".
      await page.keyboard.type(name);
      if (index === 0) await axe('trip workspace (add a place)');
      await page.keyboard.press('Enter');
      await moveSelect(name).waitFor({ timeout: 15_000 });
    }
    expect(await order(null, PLACES), `the new places are not in "No day" (${await onDay(null)})`);

    const focused = (name) =>
      moveSelect(name).evaluate((element) => element === document.activeElement);
    /**
     * "Move to" from the keyboard (#255): the arrow key only picks the next day, Enter moves the place there, and
     * focus stays on the place's control in its new day, where the move is announced.
     */
    const step = async (name, from, target) => {
      await page.keyboard.press('ArrowDown');
      // React applies a key's change before the press returns: had it moved, it would be gone from its day now.
      expect(
        (await onDay(from)).includes(format(days.moveLabel, { name })),
        `an arrow key alone moved ${name}`,
      );
      await page.keyboard.press('Enter');
      await page
        .getByRole('status')
        .filter({ hasText: format(days.moved, { name, target }) })
        .waitFor({ timeout: 15_000 });
      // A move that gives every day a plan earns that stamp: Escape closes the celebration and gives the focus
      // back to the place's control.
      for (let shown = 0; shown < 9 && (await celebration.isVisible()); shown++) {
        await page.keyboard.press('Escape');
      }
      await celebration.waitFor({ state: 'detached', timeout: 5_000 });
      expect(await focused(name), `focus left ${name}'s "Move to" after moving it to ${target}`);
    };
    const day = (index) => format(days.dayLabel, { index });
    // Both places onto day 1, in the order they were put there (Tab would reach each control; focus stands in).
    await moveSelect(PLACES[0]).focus();
    await step(PLACES[0], null, day(1));
    await moveSelect(PLACES[1]).focus();
    await step(PLACES[1], null, day(1));
    expect(await order(1, PLACES), `day 1 is not ${PLACES.join(', ')} (${await onDay(1)})`);
    // The first one on to day 2 by keyboard: day 1 is left with the second.
    await moveSelect(PLACES[0]).focus();
    await step(PLACES[0], 1, day(2));
    expect(
      (await order(1, [PLACES[1]])) && (await order(2, [PLACES[0]])),
      `moving ${PLACES[0]} to day 2 left day 1 as ${await onDay(1)} and day 2 as ${await onDay(2)}`,
    );
    // Still on its control: an arrow then Escape picks nothing and moves nothing.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    expect(
      (await moveSelect(PLACES[0]).inputValue()) === '2' && (await order(2, [PLACES[0]])),
      `Escape did not put ${PLACES[0]}'s "Move to" back on day 2`,
    );
    // Undo from the keyboard (the toast offers it for five seconds): back to day 1, before the place that
    // followed it there, with focus on the place.
    const saved = nextSave();
    await page.getByRole('button', { name: days.undo, exact: true }).focus();
    await page.keyboard.press('Enter');
    await saved;
    expect(
      (await order(1, PLACES)) && (await order(2, [])),
      `undo did not put day 1 back to ${PLACES.join(', ')} (${await onDay(1)} / ${await onDay(2)})`,
    );
    expect(await focused(PLACES[0]), `focus is not on ${PLACES[0]} after Undo`);
    await reload();
    expect(
      (await order(1, PLACES)) && (await order(2, [])) && (await order(null, [])),
      `the undone order is not kept after a reload (${await onDay(1)} / ${await onDay(2)})`,
    );
    await axe('trip workspace (places on a day)');
    if (width < 720) {
      expect(
        (await page.getByRole('link', { name: workspace.openMap, exact: true }).count()) === 1,
        'the phone has no button to open the map',
      );
    }
  });

  // ---- 3. the budget: a cost, and the savings answer changes with it
  await journey('the budget', async () => {
    const budget = copy.budgetPage;
    await go('/app/budget');
    const sentence = page.locator('#answer-sentence');
    const answer = async () => (await sentence.innerText()).replace(/\s+/g, ' ').trim();
    /** Waits until the answer reads like the catalog messages given. */
    const answers = (...templates) =>
      until(
        (sources) => {
          const text = (document.getElementById('answer-sentence')?.textContent ?? '').replace(
            /\s+/g,
            ' ',
          );
          return sources.every((source) => new RegExp(source).test(text));
        },
        templates.map((template) => shaped(template).source),
      );
    expect(await answers(copy.savings.noCosts), `with no costs the answer is "${await answer()}"`);
    await axe('budget (no costs)');
    await page.getByRole('button', { name: budget.addExpense }).first().click();
    await page.locator('#expense-description').fill('Flights to Lisbon');
    await page.locator('#expense-amount').fill('900');
    await axe('budget (add a cost)');
    await page.getByRole('button', { name: budget.submit, exact: true }).click();
    await page.getByText(budget.added, { exact: true }).waitFor({ timeout: 15_000 });
    // A cost and no monthly amount yet: the answer asks for one.
    expect(
      await answers(budget.leadNotYet, budget.restSetMonthly),
      `after the first cost the answer is "${await answer()}"`,
    );
    // The monthly slider, one step by keyboard: now there is a month.
    let saved = nextSave();
    await page.locator('#budget-monthly').focus();
    await page.keyboard.press('ArrowRight');
    expect(
      await answers(budget.leadYes, budget.restYes),
      `with a monthly amount the answer is "${await answer()}"`,
    );
    await saved;
    await axe('budget (saving monthly)');
    // Saved as much as it costs: already there.
    saved = nextSave();
    await page.locator('#budget-saved').fill('900');
    expect(
      await answers(budget.leadYes, budget.restAlready),
      `with the whole cost saved the answer is "${await answer()}"`,
    );
    await saved;
    await reload();
    expect(
      await answers(budget.leadYes, budget.restAlready),
      `the answer is not kept after a reload ("${await answer()}")`,
    );
    expect(
      (await page.getByText('Flights to Lisbon').count()) === 1,
      'the cost is gone after a reload',
    );
    await axe('budget (fully saved)');
  });

  for (const problem of problems) note(`${tag}: ${problem}`);
  await context.close();
}
