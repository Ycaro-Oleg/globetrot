import { OFFLINE_CACHE } from './offline';

/** The screens the worker saves (`TRIP_PAGES` in `public/sw.js`). */
const SCREENS = ['/app/today', '/app/trip', '/app/board', '/app/budget', '/app/lists'];
/** Longer than a slow phone needs to save five screens; an older worker never answers. */
const ANSWER_TIMEOUT_MS = 30_000;

/**
 * Whether the current trip is saved on this device. `off`: it does not come with this trip (or the page is not
 * signed in yet); `unsupported`: this browser cannot keep it.
 */
export type CopyState = 'off' | 'saving' | 'saved' | 'failed' | 'unsupported';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

let copy: CopyState = 'off';
let installPrompt: InstallPrompt | null = null;
let lastSave = 0;
let round = 0;
const listeners = new Set<() => void>();

const changed = () => listeners.forEach((listener) => listener());

export function subscribePhoneCopy(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const copyState = (): CopyState => copy;
export const canInstall = (): boolean => installPrompt !== null;

export function setCopyState(next: CopyState): void {
  // A save still running must not answer over this.
  round += 1;
  copy = next;
  changed();
}

// Chrome on Android offers the install once, early: kept for the button that asks for it.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event as InstallPrompt;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    changed();
  });
}

/** Shows the browser's own "add to home screen" question; it can be asked once per page. */
export async function askInstall(): Promise<void> {
  const prompt = installPrompt;
  installPrompt = null;
  changed();
  await prompt?.prompt().catch(() => {});
}

async function allKept(): Promise<boolean> {
  const cache = await caches.open(OFFLINE_CACHE);
  const kept = await Promise.all(SCREENS.map((path) => cache.match(path)));
  return kept.every(Boolean);
}

/** Asks the worker to save every screen of the current trip now, and says whether it did. */
export async function saveTripCopy(): Promise<void> {
  const mine = ++round;
  lastSave = Date.now();
  copy = 'saving';
  changed();
  let saved: boolean;
  try {
    const registration = await navigator.serviceWorker.ready;
    const answer = await new Promise<boolean | null>((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(null), ANSWER_TIMEOUT_MS);
      channel.port1.onmessage = (event) => {
        clearTimeout(timer);
        resolve(event.data === true);
      };
      registration.active?.postMessage({ type: 'warm' }, [channel.port2]);
    });
    // Without a connection nothing new is saved: what matters is whether the copy is there.
    saved = answer ?? false;
    if (!saved && (answer === null || !navigator.onLine)) saved = await allKept();
  } catch {
    saved = false;
  }
  if (mine !== round) return;
  copy = saved ? 'saved' : 'failed';
  changed();
}

/** Saves again when the person leaves the page, so the copy has what they just changed; not on every glance. */
export function saveOnLeave(): void {
  if (document.visibilityState === 'hidden' && navigator.onLine && Date.now() - lastSave > 60_000) {
    void saveTripCopy();
  }
}
