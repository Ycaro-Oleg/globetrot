import { isoWeekOf, localDateIn } from '@globetrot/domain';
import { SUPPORTED_LOCALES, type SupportedLocale } from '@globetrot/i18n';
import { providerStop, reportFailure, type BatchStop } from '../email/batch';
import { emailErrorCode, type EmailPort, type EmailSendFailure } from '../email/templates';
import type { Clock } from '../ports';
import type { Notifier } from '../notifications/notifier';

export interface WeeklyTarget {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly locale: string;
  readonly timeZone: string | null;
  readonly tripTitle: string | null;
}

export interface WeeklyNoticeStore {
  /**
   * Verified accounts with the weekly reminder on, saving monthly for an active trip, with no check-in and no
   * reminder in `week`.
   */
  due(week: string, limit: number): Promise<WeeklyTarget[]>;
  claim(userId: string, week: string, at: Date): Promise<boolean>;
  release(userId: string, week: string): Promise<void>;
}

const BATCH = 200;

/**
 * The weekly saving reminder (ADR-0026): on the person's Sunday, if the week has no check-in yet, one short email
 * with the link to check in. At most one per person and week; claimed before sending, given back if it failed.
 * A failure is handed to `onFailure` with its code only (#218), and the batch goes on with the next person,
 * except on a failure that is the provider's for everyone (`RESEND_429` after the adapter's retries, `RESEND_401`,
 * `RESEND_403`): then the batch stops for the round (`stopped` says why), so the rest are neither tried nor claimed.
 */
export function createWeeklyReminders(deps: {
  readonly store: WeeklyNoticeStore;
  readonly email: EmailPort;
  readonly clock: Clock;
  readonly appUrl: string;
  readonly onFailure?: (failure: EmailSendFailure) => Promise<void> | void;
  /** Also a push to the person's phones (ADR-0040), after the email went out. */
  readonly notifier?: Notifier;
}) {
  const todayUrl = new URL('/app/today', deps.appUrl).toString();
  return {
    async run(): Promise<{ sent: number; failed: number; stopped: BatchStop | null }> {
      const now = deps.clock.now();
      const week = isoWeekOf(localDateIn(now, null));
      let sent = 0;
      let failed = 0;
      for (const target of await deps.store.due(week, BATCH)) {
        const local = localDateIn(now, target.timeZone);
        // Only on the person's own Sunday, and only for the week it is for them too.
        if (new Date(`${local}T00:00:00Z`).getUTCDay() !== 0 || isoWeekOf(local) !== week) continue;
        if (!(await deps.store.claim(target.userId, week, now))) continue;
        const locale: SupportedLocale = (SUPPORTED_LOCALES as readonly string[]).includes(
          target.locale,
        )
          ? (target.locale as SupportedLocale)
          : 'en';
        try {
          await deps.email.send({
            to: target.email,
            template: 'weeklyCheckin',
            locale,
            data: {
              url: todayUrl,
              name: target.name,
              expiresInHours: 24,
              ...(target.tripTitle ? { tripTitle: target.tripTitle } : {}),
            },
          });
          sent += 1;
          await deps.notifier?.notify([target.userId], {
            kind: 'weekly',
            values: { trip: target.tripTitle ?? '' },
            path: '/(tabs)',
          });
        } catch (error) {
          failed += 1;
          const code = emailErrorCode(error);
          await deps.store.release(target.userId, week);
          await reportFailure(deps.onFailure, {
            template: 'weeklyCheckin',
            userId: target.userId,
            code,
          });
          // The provider's limit or refusal: nobody after is tried (or claimed) this round.
          const stopped = providerStop(code);
          if (stopped) return { sent, failed, stopped };
        }
      }
      return { sent, failed, stopped: null };
    },
  };
}

export type WeeklyReminders = ReturnType<typeof createWeeklyReminders>;
