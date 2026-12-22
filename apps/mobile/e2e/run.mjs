// Drives the installed Android app from first run to a planned trip with Maestro (flows/*.yaml, in order), against the real API,
// web app, PostgreSQL and Mailpit. Used by .github/workflows/android.yml; needs a running emulator or phone (adb).
//
//   node apps/mobile/e2e/run.mjs --apk app-release.apk --locale pt-BR --night no --font 1.0 --out /tmp/journey
//
// The app must be built with EXPO_PUBLIC_API_ORIGIN=http://10.0.2.2:3000 (the host, seen from the emulator). Texts come
// from the message catalogs, so a copy change does not break the journey.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import en from '../../../packages/i18n/messages/en.json' with { type: 'json' };
import ptBR from '../../../packages/i18n/messages/pt-BR.json' with { type: 'json' };

const APP = 'br.com.globetrot.app';
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const { values: options } = parseArgs({
  options: {
    apk: { type: 'string' },
    locale: { type: 'string', default: 'pt-BR' },
    night: { type: 'string', default: 'no' },
    font: { type: 'string', default: '1.0' },
    out: { type: 'string', default: '/tmp/journey' },
  },
});
const copy = options.locale === 'en' ? en : ptBR;
mkdirSync(options.out, { recursive: true });

const children = [];
let log = '';
function start(command, args, extra) {
  const child = spawn(command, args, { ...extra, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk) => (log += chunk));
  child.stderr.on('data', (chunk) => (log += chunk));
  children.push(child);
}
async function waitFor(url) {
  for (let attempt = 0; attempt < 90; attempt++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await new Promise((wait) => setTimeout(wait, 500));
  }
  throw new Error(`Nothing answered at ${url}\n${log.slice(-2000)}`);
}

async function servers() {
  const web = resolve(root, 'apps/web/.next/standalone/apps/web');
  const api = resolve(root, 'apps/api/dist/index.js');
  if (!existsSync(resolve(web, 'server.js')) || !existsSync(api)) {
    throw new Error(
      'Build first: pnpm turbo run build --filter=@globetrot/web --filter=@globetrot/api',
    );
  }
  cpSync(resolve(root, 'apps/web/.next/static'), resolve(web, '.next/static'), { recursive: true });
  cpSync(resolve(root, 'apps/web/public'), resolve(web, 'public'), { recursive: true });
  start('node', [api], {
    cwd: root,
    env: {
      ...process.env,
      FEATURE_PIP: 'true',
      API_PORT: '4000',
      BETTER_AUTH_URL: 'http://localhost:3000',
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
      EMAIL_FROM: 'Globetrot <hello@globetrot.local>',
      EMAIL_COOLDOWN_SECONDS: '1',
      WIKIPEDIA_PLACES: 'off',
    },
  });
  start('node', ['server.js'], {
    cwd: web,
    env: {
      ...process.env,
      FEATURE_PIP: 'true',
      PORT: '3000',
      HOSTNAME: '0.0.0.0',
      API_INTERNAL_URL: 'http://localhost:4000',
      NODE_ENV: 'production',
    },
  });
  await waitFor('http://localhost:4000/health');
  await waitFor('http://localhost:3000/login');
}

function adb(...args) {
  const done = spawnSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (done.status !== 0) throw new Error(`adb ${args.join(' ')}: ${done.stderr || done.stdout}`);
  return done.stdout;
}

/** Every string of the catalog the journey names (`${...}` in the flow), as the pattern Maestro matches. */
const pattern = (text) =>
  text
    .replace(/\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '\u0000')
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll('\u0000', '.*');
const strings = {
  START: copy.mobile.welcome.start,
  CONTINUE: copy.mobile.common.continue,
  NOTES: copy.mobile.onboarding.planning.notes,
  WHERE: copy.mobile.onboarding.where.title,
  COUPLE: copy.mobile.onboarding.who.couple,
  WHEN: copy.mobile.onboarding.when.title,
  WEEK_START: copy.mobile.offer.weekStart,
  CREATE_ACCOUNT: copy.mobile.auth.createAccount,
  SIGN_UP_TITLE: copy.mobile.auth.signUpTitle,
  NAME: copy.mobile.auth.name,
  EMAIL: copy.mobile.auth.email,
  PASSWORD: copy.mobile.auth.password,
  VERIFY_TITLE: copy.mobile.auth.verifyTitle,
  VERIFY_CHECK: copy.mobile.auth.verifyCheck,
  LATER: copy.mobile.notifications.later,
  TAB_TRIP: copy.mobile.tabs.trip,
  TAB_DISCOVER: copy.mobile.tabs.discover,
  TAB_PROFILE: copy.mobile.tabs.profile,
  MAP: copy.mobile.home.map,
  DAYS: copy.mobile.home.days,
  BUDGET: copy.mobile.home.budget,
  LISTS: copy.mobile.home.lists,
  PIP: copy.mobile.home.pip,
  PEOPLE: `${copy.tripMembers.title}{more}`,
  ADD_STOP: copy.mobile.board.addStop,
  SHEET_UP: copy.mobile.board.sheetUp,
  STOP_DETAILS: copy.mobile.board.details,
  ADD_PLACE: copy.daysPage.addPlace,
  MORE_MONTHLY: copy.mobile.budget.more,
  ADD_COST: copy.mobile.budget.addCost,
  LISTS_TITLE: copy.mobile.lists.title,
  PLAN_PREVIEW: `${copy.mobile.discover.preview}{more}`,
  TRIPS: copy.mobile.profile.trips,
  SETTINGS: copy.mobile.profile.settings,
};

let failed = false;
const broken = [];
try {
  await servers();
  adb('wait-for-device');
  // "Pixel Launcher isn't responding" and the like: a slow emulator's own dialogs would cover the app. Ours still count:
  // a crash is read from the device log below.
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');
  adb('shell', 'am', 'force-stop', 'com.google.android.apps.nexuslauncher');
  adb('install', '-r', options.apk);
  adb('shell', 'cmd', 'uimode', 'night', options.night);
  adb('shell', 'settings', 'put', 'system', 'font_scale', options.font);
  adb('shell', 'cmd', 'locale', 'set-app-locales', APP, '--locales', options.locale);
  // A calm status bar (9:30, full battery, no icons): these captures are also the store's screenshots.
  adb('shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1');
  const bar = (...extras) =>
    adb('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', ...extras);
  bar('-e', 'command', 'enter');
  bar('-e', 'command', 'clock', '-e', 'hhmm', '0930');
  bar('-e', 'command', 'network', '-e', 'satellite', 'hide');
  bar('-e', 'command', 'network', '-e', 'wifi', 'show', '-e', 'level', '4', '-e', 'fully', 'true');
  bar('-e', 'command', 'battery', '-e', 'level', '100', '-e', 'plugged', 'false');
  bar('-e', 'command', 'notifications', '-e', 'visible', 'false');
  adb('logcat', '-c');
  const run = Date.now().toString(36);
  const env = {
    ...Object.fromEntries(Object.entries(strings).map(([key, text]) => [key, pattern(text)])),
    COUNTRY: options.locale === 'en' ? 'Japan' : 'Japão',
    HOME: options.locale === 'en' ? 'New York.*' : 'São Paulo.*',
    ADDRESS: `android-${run}@example.com`,
    SECRET: 'correct horse battery staple',
    MAIL: 'http://localhost:8025',
  };
  // One flow at a time and all of them, so one broken screen does not hide the others. Without an account there is
  // nothing after the first.
  const flows = readdirSync(resolve(here, 'flows')).sort();
  for (const name of flows) {
    const flow = spawnSync(
      'maestro',
      [
        'test',
        ...Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
        '--debug-output',
        resolve(options.out, 'maestro'),
        resolve(here, 'flows', name),
      ],
      { cwd: options.out, stdio: 'inherit', timeout: 6 * 60_000 },
    );
    if (flow.status === 0) continue;
    failed = true;
    broken.push(name);
    if (name === flows[0]) break;
  }
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  const logcat = spawnSync('adb', ['logcat', '-d'], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  writeFileSync(resolve(options.out, 'logcat.txt'), logcat.stdout ?? '');
  writeFileSync(resolve(options.out, 'servers.txt'), log);
  const problems = (logcat.stdout ?? '')
    .split('\n')
    .filter((line) =>
      /FATAL EXCEPTION|ANR in br\.com\.globetrot|AndroidRuntime: |ReactNativeJS: .*(Error|Warning)| E ReactNativeJS/.test(
        line,
      ),
    );
  if (problems.length > 0)
    console.log(`\nFrom the device log:\n${problems.slice(0, 60).join('\n')}`);
  if (problems.some((line) => /FATAL EXCEPTION|ANR in/.test(line))) failed = true;
  if (failed) console.log(`\nServers:\n${log.slice(-3000)}`);
  for (const child of children) child.kill();
}
if (broken.length > 0) console.log(`\nFlows that failed: ${broken.join(', ')}`);
process.exit(failed ? 1 : 0);
