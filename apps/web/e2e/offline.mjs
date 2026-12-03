/* global document, caches */
// Offline reading, as someone at the airport lives it (ADR-0027): a new account opens its trip once, loses the
// connection, and then opens the home-screen icon, the site's address and every trip screen, none of them opened
// before. Run by `journey.mjs`; needs the production build, since development has no service worker.
const SCREENS = ['/app/today', '/app/trip', '/app/board', '/app/budget', '/app/lists'];
const TRIP = 'Lisbon 2027';

export async function offlineJourney(
  browser,
  { width, height, locale },
  { WEB, CATALOGS, PASSWORD, RUN, mailLink, note },
) {
  const tag = `${width}px/${locale} offline`;
  const copy = CATALOGS[locale];
  const email = `e2e-${RUN}-off-${width}-${locale.toLowerCase()}@example.com`;
  const context = await browser.newContext({ viewport: { width, height }, locale });
  await context.addCookies([{ name: 'globetrot_locale', value: locale, url: WEB }]);
  const page = await context.newPage();
  try {
    await page.goto(`${WEB}/signup`);
    await page.waitForLoadState('networkidle');
    await page.getByLabel(copy.auth.firstName, { exact: true }).fill('Caio');
    await page.getByLabel(copy.auth.email, { exact: true }).fill(email);
    await page.getByLabel(copy.auth.password, { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: copy.auth.signup.submit, exact: true }).click();
    await page
      .getByRole('heading', { name: copy.auth.signup.sentTitle })
      .waitFor({ timeout: 20_000 });
    await page.goto(await mailLink(email));
    await page.goto(`${WEB}/app/trips`);
    await page.waitForLoadState('networkidle');
    await page.locator('main summary').first().click();
    await page.locator('form#create-trip-form-body input[name=title]').fill(TRIP);
    await page.locator('form#create-trip-form-body button[type=submit]').click();
    await page.waitForURL(/\/app\/trips\/[0-9a-f-]{36}/, { timeout: 15_000 });
    // One look at the trip, online: the free week has offline reading open.
    await page.goto(`${WEB}/app/trip`);
    const saved = await page
      .waitForFunction(
        async (screens) => {
          if (!navigator.serviceWorker.controller) return false;
          const kept = await Promise.all(screens.map((path) => caches.match(path)));
          return kept.every(Boolean);
        },
        SCREENS,
        { timeout: 30_000, polling: 500 },
      )
      .then(() => true)
      .catch(() => false);
    if (!saved) note(`${tag}: the trip's screens were not saved`);
    // The trip's page says so, in words: someone at the gate must not have to guess.
    await page
      .getByText(copy.shell.phone.state.saved, { exact: true })
      .waitFor({ timeout: 35_000 })
      .catch(() => note(`${tag}: the page does not say the trip is saved`));
    await page.waitForLoadState('networkidle');
    // The browser's own cache can be emptied by the phone: every file the screens name must be in ours.
    const missing = await page.evaluate(async (screens) => {
      const files = new Set();
      for (const path of screens) {
        const html = (await (await caches.match(path))?.text()) ?? '';
        for (const [file] of html.matchAll(/\/_next\/static\/[\w\-./~%]+\.(?:css|js)/g))
          files.add(file);
      }
      const kept = await Promise.all([...files].map((file) => caches.match(file)));
      return { named: files.size, lost: kept.filter((hit) => !hit).length };
    }, SCREENS);
    if (missing.named === 0 || missing.lost > 0)
      note(`${tag}: ${missing.lost} of ${missing.named} files of the screens are not saved`);
    await page.close();

    await context.setOffline(true);
    for (const path of ['/app', '/', ...SCREENS]) {
      // A new tab each time, as from the icon: nothing of the page before is left in memory.
      const tab = await context.newPage();
      const problems = [];
      tab.on('pageerror', (error) => problems.push(error.message));
      try {
        await tab.goto(`${WEB}${path}`, { timeout: 15_000 });
        await tab.getByText(copy.shell.offline.reading).first().waitFor({ timeout: 10_000 });
        const seen = await tab.evaluate(() => ({
          text: document.body.innerText,
          unstyled: [...document.querySelectorAll('link[rel=stylesheet]')].filter(
            (link) => !link.sheet,
          ).length,
        }));
        if (!seen.text.includes(TRIP)) note(`${tag}: ${path} does not show the trip`);
        if (seen.unstyled > 0) note(`${tag}: ${path} misses ${seen.unstyled} stylesheet(s)`);
        if (problems.length > 0) note(`${tag}: ${path}: ${problems[0].split('\n')[0]}`);
      } catch (error) {
        note(`${tag}: ${path} does not open: ${error.message.split('\n')[0]} ${problems[0] ?? ''}`);
      }
      await tab.close();
    }
  } catch (error) {
    note(`${tag}: stopped: ${error.message.split('\n')[0]} (at ${page.url()})`);
  } finally {
    await context.close();
  }
}
