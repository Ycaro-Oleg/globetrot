import {
  departurePlan,
  leavesCountry,
  localDateIn,
  toLocalDate,
  type DepartureStepKey,
} from '@globetrot/domain';
import { SUPPORTED_LOCALES, type SupportedLocale } from '@globetrot/i18n';
import { providerStop, reportFailure, type BatchStop } from '../email/batch';
import { emailErrorCode, type EmailPort, type EmailSendFailure } from '../email/templates';
import type { Clock } from '../ports';

/** A trip with a pass, and the owner the email goes to. */
export interface DepartureTarget {
  readonly tripId: string;
  readonly tripTitle: string;
  readonly tripCurrency: string;
  readonly startDate: string;
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly locale: string;
  readonly timeZone: string | null;
  readonly homeCountry: string | null;
  readonly countryCodes: readonly (string | null)[];
  /** Steps marked as done. */
  readonly done: readonly string[];
  /** Steps already written about. */
  readonly sent: readonly string[];
}

export interface DepartureNoticeStore {
  /** Trips ahead with a pass in force whose owner gets these emails, after `after` in id order. */
  page(after: string | null, now: Date, limit: number): Promise<DepartureTarget[]>;
  /** The steps this call marked; one another round had is left out. */
  claim(tripId: string, steps: readonly string[], at: Date): Promise<string[]>;
  release(tripId: string, steps: readonly string[]): Promise<void>;
}

const PAGE = 200;

/**
 * The emails of the plan until departure (ADR-0044), for a trip with a pass: when a step's suggested day comes and it
 * is not done, its owner gets one email with every step due and not written about yet. Each step is written about
 * once. Claimed before sending and given back if it failed; a failure of the provider for everyone stops the round,
 * as in the weekly reminder (#218).
 */
export function createDepartureReminders(deps: {
  readonly store: DepartureNoticeStore;
  readonly email: EmailPort;
  readonly clock: Clock;
  readonly appUrl: string;
  readonly onFailure?: (failure: EmailSendFailure) => Promise<void> | void;
}) {
  return {
    async run(): Promise<{ sent: number; failed: number; stopped: BatchStop | null }> {
      const now = deps.clock.now();
      let sent = 0;
      let failed = 0;
      let after: string | null = null;
      for (;;) {
        const targets: DepartureTarget[] = await deps.store.page(after, now, PAGE);
        for (const target of targets) {
          const written = new Set(target.sent);
          const due = departurePlan({
            startDate: toLocalDate(target.startDate),
            today: localDateIn(now, target.timeZone),
            abroad: leavesCountry(target.countryCodes, target.homeCountry, target.tripCurrency),
            done: new Set(target.done),
          })
            .filter((step) => step.due && !step.done && !written.has(step.key))
            .map((step) => step.key);
          if (due.length === 0) continue;
          const claimed = new Set(await deps.store.claim(target.tripId, due, now));
          const steps: DepartureStepKey[] = due.filter((key) => claimed.has(key));
          if (steps.length === 0) continue;
          const locale: SupportedLocale = (SUPPORTED_LOCALES as readonly string[]).includes(
            target.locale,
          )
            ? (target.locale as SupportedLocale)
            : 'en';
          try {
            await deps.email.send({
              to: target.email,
              template: 'departureSteps',
              locale,
              data: {
                url: new URL(`/app/trips/${target.tripId}/departure`, deps.appUrl).toString(),
                name: target.name,
                expiresInHours: 24,
                tripTitle: target.tripTitle,
                steps,
              },
            });
            sent += 1;
          } catch (error) {
            failed += 1;
            const code = emailErrorCode(error);
            await deps.store.release(target.tripId, steps);
            await reportFailure(deps.onFailure, {
              template: 'departureSteps',
              userId: target.userId,
              code,
            });
            const stopped = providerStop(code);
            if (stopped) return { sent, failed, stopped };
          }
        }
        if (targets.length < PAGE) return { sent, failed, stopped: null };
        after = targets.at(-1)?.tripId ?? null;
      }
    },
  };
}

export type DepartureReminders = ReturnType<typeof createDepartureReminders>;
