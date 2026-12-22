/**
 * Between sign-up and the confirmed email. The password stays **in memory only** (never on disk), so when the person
 * comes back from the confirmation link it signs in by itself. The address goes to secure storage: if Android closes
 * the app while they read their mail, it reopens on the same screen and asks only for the password.
 */
import { secureDelete, secureGet, secureSet } from './secure-storage';

const KEY = 'globetrot.pending.email';
let pending: { email: string; password: string } | null = null;

export async function setPendingSignUp(email: string, password: string): Promise<void> {
  pending = { email, password };
  // Without it only the reopening is lost.
  await secureSet(KEY, email).catch(() => undefined);
}

export const getPendingSignUp = () => pending;

/** The address still waiting to be confirmed, also after the app was closed. */
export async function pendingEmail(): Promise<string | null> {
  return pending?.email ?? (await secureGet(KEY).catch(() => null));
}

export async function clearPendingSignUp(): Promise<void> {
  pending = null;
  await secureDelete(KEY).catch(() => undefined);
}
