import type { EmailSendFailure } from './templates';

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
