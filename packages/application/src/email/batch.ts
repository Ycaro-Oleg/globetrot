import type { EmailSendFailure } from './templates';

/**
 * The provider refused for its limit even after the adapter's own retries (Resend's `429`: a daily quota, say).
 * Everyone after would fail the same way, each costing a request, an audit row and a monitoring event, so a batch
 * stops for the round on it (#218). The next round tries again.
 */
export const isProviderLimit = (code: string): boolean => code === 'RESEND_429';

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
