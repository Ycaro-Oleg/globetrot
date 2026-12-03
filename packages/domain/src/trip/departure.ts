/**
 * The plan until departure (ADR-0044): what to buy and do, each with a suggested date counted back from the trip's
 * first day. The dates are Globetrot's suggestion for a calm trip, never a rule, a price or someone else's deadline.
 */
import type { LocalDate } from '../time/local-date';
import { toLocalDate } from '../time/local-date';

export const DEPARTURE_STEPS = [
  { key: 'passport', daysBefore: 180, abroadOnly: true },
  { key: 'entryRules', daysBefore: 120, abroadOnly: true },
  { key: 'flights', daysBefore: 75, abroadOnly: false },
  { key: 'stays', daysBefore: 60, abroadOnly: false },
  { key: 'vaccines', daysBefore: 60, abroadOnly: true },
  { key: 'insurance', daysBefore: 30, abroadOnly: true },
  { key: 'cards', daysBefore: 21, abroadOnly: true },
  { key: 'transfers', daysBefore: 14, abroadOnly: false },
  { key: 'esim', daysBefore: 14, abroadOnly: true },
  { key: 'documents', daysBefore: 7, abroadOnly: false },
  { key: 'packing', daysBefore: 3, abroadOnly: false },
  { key: 'checkin', daysBefore: 2, abroadOnly: false },
  { key: 'offline', daysBefore: 1, abroadOnly: false },
] as const;
export type DepartureStepKey = (typeof DEPARTURE_STEPS)[number]['key'];
export const DEPARTURE_STEP_KEYS = DEPARTURE_STEPS.map((step) => step.key) as [
  DepartureStepKey,
  ...DepartureStepKey[],
];

const ABROAD_ONLY: ReadonlySet<string> = new Set(
  DEPARTURE_STEPS.filter((step) => step.abroadOnly).map((step) => step.key),
);

/** Whether a suggestion is only for a trip that leaves the person's country (a passport, a travel eSIM). */
export const isAbroadOnly = (task: string): boolean => ABROAD_ONLY.has(task);

const HOME_OF_CURRENCY: Readonly<Record<string, string>> = { BRL: 'BR', USD: 'US' };

/**
 * Whether the trip leaves the person's country. Their home country decides; without one, a trip counted in reais or
 * US dollars is taken to start there. When it cannot be told, it is abroad: an extra step is safer than a missing one.
 */
export function leavesCountry(
  countryCodes: readonly (string | null)[],
  homeCountry: string | null,
  tripCurrency: string,
): boolean {
  const home = homeCountry ?? HOME_OF_CURRENCY[tripCurrency] ?? null;
  return home === null || countryCodes.length === 0 || countryCodes.some((code) => code !== home);
}

export interface DepartureStep {
  readonly key: DepartureStepKey;
  /** The suggested last day; already past on a trip planned late, which means now. */
  readonly dueOn: LocalDate;
  readonly done: boolean;
  readonly due: boolean;
}

/** The trip's steps in date order. Empty once the trip has begun. */
export function departurePlan(input: {
  readonly startDate: LocalDate;
  readonly today: LocalDate;
  readonly abroad: boolean;
  readonly done: ReadonlySet<string>;
}): DepartureStep[] {
  if (input.startDate <= input.today) return [];
  const start = Date.parse(`${input.startDate}T00:00:00Z`);
  return DEPARTURE_STEPS.filter((step) => input.abroad || !step.abroadOnly).map((step) => {
    const dueOn = toLocalDate(
      new Date(start - step.daysBefore * 86_400_000).toISOString().slice(0, 10),
    );
    return {
      key: step.key,
      dueOn,
      done: input.done.has(step.key),
      due: dueOn <= input.today,
    };
  });
}

/** What the free plan shows: what is done and the next step. The rest of the plan is a paid tool (ADR-0044). */
export function freeDepartureSteps(steps: readonly DepartureStep[]): DepartureStep[] {
  const next = steps.find((step) => !step.done);
  return steps.filter((step) => step.done || step === next);
}
