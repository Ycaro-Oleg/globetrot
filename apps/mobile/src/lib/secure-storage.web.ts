/**
 * The web preview only (used to look at the screens in a browser, never shipped): no Keychain there, so the
 * token sits in sessionStorage for the tab's life.
 */
export const secureGet = async (key: string) => globalThis.sessionStorage?.getItem(key) ?? null;
export const secureSet = async (key: string, value: string) =>
  globalThis.sessionStorage?.setItem(key, value);
export const secureDelete = async (key: string) => globalThis.sessionStorage?.removeItem(key);
