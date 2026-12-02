import {
  priceCurrencyFor,
  TRIAL_ENDED_NOTICE_DAYS,
  TRIAL_ENDING_NOTICE_HOURS,
  TRIAL_TERMS,
} from '@globetrot/domain';
import { SUPPORTED_LOCALES, type SupportedLocale } from '@globetrot/i18n';
import { providerStop, reportFailure, type BatchStop } from '../email/batch';
import { emailErrorCode, type EmailPort, type EmailSendFailure } from '../email/templates';
import type { Clock } from '../ports';
import type { Notifier } from '../notifications/notifier';

export type TrialNoticeKind = 'trial-ending' | 'trial-ended';

export interface TrialNoticeTarget {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly locale: string;
  /** The person's chosen currency: prices are quoted in reais only when it is BRL (ADR-0023). */
  readonly currency?: string;
  readonly signedUpAt: Date;
  /** The trip changed most recently (not archived), named in the email; null without one. */
  readonly tripTitle?: string | null;
}

export interface TrialNoticeStore {
  /** Verified accounts that signed up in `(after, upTo]`, without a plan paid past `now`, not yet sent `kind`. */
  due(
    kind: TrialNoticeKind,
    range: { after: Date; upTo: Date },
    now: Date,
    limit: number,
  ): Promise<TrialNoticeTarget[]>;
  claim(userId: string, kind: TrialNoticeKind, at: Date): Promise<boolean>;
  release(userId: string, kind: TrialNoticeKind): Promise<void>;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BATCH = 100;

/**
 * The two trial emails (ADR-0019): two days before the free week ends, and once after it ended. Each is sent at
 * most once per account: it is claimed before sending and the claim is given back if sending fails. A failure is
 * handed to `onFailure` with its code only (#218), and the batch goes on with the next person, except on a failure
 * that is the provider's for everyone (`RESEND_429` after the adapter's retries, `RESEND_401`, `RESEND_403`): then
 * the round stops (`stopped` says why), so the rest are neither tried nor claimed.
 */
export function createTrialReminders(deps: {
  readonly store: TrialNoticeStore;
  readonly email: EmailPort;
  readonly clock: Clock;
  /** The public web origin, for the link to the plans. */
  readonly appUrl: string;
  readonly onFailure?: (failure: EmailSendFailure) => Promise<void> | void;
  /** Also a push before the free week ends (ADR-0040), after the email went out. */
  readonly notifier?: Notifier;
}) {
  const trial = TRIAL_TERMS.days * DAY;
  const planUrl = new URL('/app/plan', deps.appUrl).toString();

  async function send(
    kind: TrialNoticeKind,
    range: { after: Date; upTo: Date },
    now: Date,
  ): Promise<{ sent: number; failed: number; stopped: BatchStop | null }> {
    let sent = 0;
    let failed = 0;
    const template = kind === 'trial-ending' ? 'trialEnding' : 'trialEnded';
    for (const target of await deps.store.due(kind, range, now, BATCH)) {
      if (!(await deps.store.claim(target.userId, kind, now))) continue;
      const locale: SupportedLocale = (SUPPORTED_LOCALES as readonly string[]).includes(
        target.locale,
      )
        ? (target.locale as SupportedLocale)
        : 'en';
      const endsAt = target.signedUpAt.getTime() + trial;
      try {
        await deps.email.send({
          to: target.email,
          template,
          locale,
          data: {
            url: planUrl,
            name: target.name,
            expiresInHours: Math.max(1, Math.round((endsAt - now.getTime()) / HOUR)),
            priceCurrency: priceCurrencyFor(target.currency),
            ...(target.tripTitle ? { tripTitle: target.tripTitle } : {}),
          },
        });
        sent += 1;
        if (kind === 'trial-ending') {
          await deps.notifier?.notify([target.userId], {
            kind: 'trialEnding',
            values: { days: Math.max(1, Math.round((endsAt - now.getTime()) / DAY)) },
            path: '/offer',
          });
        }
      } catch (error) {
        failed += 1;
        const code = emailErrorCode(error);
        await deps.store.release(target.userId, kind);
        await reportFailure(deps.onFailure, { template, userId: target.userId, code });
        // The provider's limit or refusal: nobody after is tried (or claimed) this round.
        const stopped = providerStop(code);
        if (stopped) return { sent, failed, stopped };
      }
    }
    return { sent, failed, stopped: null };
  }

  return {
    async run(): Promise<{
      ending: number;
      ended: number;
      failed: number;
      stopped: BatchStop | null;
    }> {
      const now = deps.clock.now();
      const t = now.getTime();
      // Ends within the next 48 hours: signed up between 7 days ago and 5 days ago.
      const ending = await send(
        'trial-ending',
        {
          after: new Date(t - trial),
          upTo: new Date(t - trial + TRIAL_ENDING_NOTICE_HOURS * HOUR),
        },
        now,
      );
      // Stopped by the provider, the second kind would only fail the same way: it waits for the next round.
      if (ending.stopped)
        return { ending: ending.sent, ended: 0, failed: ending.failed, stopped: ending.stopped };
      // Ended in the last 3 days.
      const ended = await send(
        'trial-ended',
        { after: new Date(t - trial - TRIAL_ENDED_NOTICE_DAYS * DAY), upTo: new Date(t - trial) },
        now,
      );
      return {
        ending: ending.sent,
        ended: ended.sent,
        failed: ending.failed + ended.failed,
        stopped: ended.stopped,
      };
    },
  };
}
