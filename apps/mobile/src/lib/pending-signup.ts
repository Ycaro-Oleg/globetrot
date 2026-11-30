/**
 * Between sign-up and the confirmed email, the app keeps the address and the password **in memory only** (never on
 * disk), so when the person comes back from the confirmation link it signs in by itself. If the app is closed in
 * between, they sign in by hand.
 */
let pending: { email: string; password: string } | null = null;

export const setPendingSignUp = (email: string, password: string) => {
  pending = { email, password };
};
export const getPendingSignUp = () => pending;
export const clearPendingSignUp = () => {
  pending = null;
};
