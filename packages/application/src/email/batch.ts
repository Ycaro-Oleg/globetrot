import type { EmailSendFailure } from './templates';

/** Why a batch stopped for the round, as the worker logs it. */
export type BatchStop = 'provider limit' | 'provider refused';

/**
 * A failure that is the provider's for everyone, not this person's: its limit even after the adapter's own retries
 * (`RESEND_429`: a daily quota, say), or a refusal of the account (`RESEND_401`, `RESEND_403`: a revoked key, a
 * sending domain no longer verified). Everyone after would fail the same way, each costing a request, an
 * append-only audit row and a monitoring event, so a batch stops for the round on it (#218). The next round tries
 * again. `null` for any other code: the batch goes on.
 */
export function providerStop(code: string): BatchStop | null {
  if (code === 'RESEND_429') return 'provider limit';
  if (code === 'RESEND_401' || code === 'RESEND_403') return 'provider refused';
  return null;
}

/**
 * Hands a failed batch email to the caller's `onFailure` (monitoring and the dashboard count, #218). Recording it
 * can fail too: that is swallowed, so one person's email never stops the rest of the batch.
 */
export async function reportFailure(
  onFailure: ((failure: EmailSendFailure) => Promise<void> | void) | undefined,
  failure: EmailSendFailure,
): Promise<void> {
  try {
    await onFailure?.(failure);
  } catch {
    // The send already failed and the claim was given back; the next round tries again.
  }
}
