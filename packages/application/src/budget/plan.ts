import {
  add,
  guessLinesLeft,
  guessRemainder,
  money,
  toLocalDate,
  zero,
  type ExpenseCategory,
  type ExpenseStatus,
  type TripPlan,
} from '@globetrot/domain';
import type { ExpenseRecord, SavingsRecord, TripRecord } from '../ports';

/**
 * The trip's rough guess and what it still counts for: the guess minus every other cost, never below zero
 * (business rules, "the first trip"). Null without a guess.
 */
export function guessOf(expenses: readonly ExpenseRecord[], currency: string) {
  const record = expenses.find((expense) => expense.guess);
  if (!record) return null;
  const others = expenses
    .filter((expense) => !expense.guess)
    .reduce((sum, expense) => add(sum, money(expense.tripAmountMinor, currency)), zero(currency));
  const amount = money(record.tripAmountMinor, currency);
  const counted = guessRemainder(amount, others);
  const parts = (record.guessLines ?? []).map((line) => ({
    category: line.category as ExpenseCategory,
    amount: money(BigInt(line.amountMinor), currency),
  }));
  const left = guessLinesLeft(
    parts,
    (category) =>
      expenses
        .filter((expense) => !expense.guess && expense.category === category)
        .reduce(
          (sum, expense) => add(sum, money(expense.tripAmountMinor, currency)),
          zero(currency),
        ),
    counted,
  );
  return {
    record,
    amount,
    counted,
    lines: parts.map((part, index) => ({ ...part, counted: left[index]! })),
  };
}

/** The domain's view of a trip. The budget needs only costs and savings; readiness also reads stops and lists. */
export function planOf(
  trip: TripRecord,
  expenses: readonly ExpenseRecord[],
  savings: SavingsRecord | null,
  extra: { stops?: TripPlan['stops']; checklist?: TripPlan['checklist'] } = {},
): TripPlan {
  const guess = guessOf(expenses, trip.currency);
  return {
    currency: toCurrency(trip.currency),
    startDate: trip.startDate === null ? null : toLocalDate(trip.startDate),
    stops: extra.stops ?? [],
    // Totals count the rough guess only for what the real costs have not covered yet.
    expenses: expenses.flatMap((record) => {
      const amount = record.guess
        ? (guess?.counted ?? zero(trip.currency))
        : money(record.tripAmountMinor, trip.currency);
      if (amount.amountMinor === 0n) return [];
      return [
        {
          id: record.id,
          category: record.category as ExpenseCategory,
          stopId: record.destinationId,
          status: record.status as ExpenseStatus,
          amount,
        },
      ];
    }),
    checklist: extra.checklist ?? [],
    savings: {
      saved: money(savings?.savedMinor ?? 0n, trip.currency),
      monthly: money(savings?.monthlyMinor ?? 0n, trip.currency),
    },
  };
}
const toCurrency = (code: string) => zero(code).currency;
