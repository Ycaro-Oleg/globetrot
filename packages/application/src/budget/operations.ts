import {
  add,
  convert,
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  exchangeRate,
  fromDecimal,
  money,
  MoneyError,
  savingsPlan,
  subtract,
  sum,
  toDecimalString,
  tripTotals,
  toLocalDate,
  type ExpenseCategory,
  type ExpenseStatus,
  type Money,
} from '@globetrot/domain';
import { z } from 'zod';
import type { Actor } from '../actor';
import { canonicalJson } from '../canonical-json';
import { stampsEarnedSchema } from '../checklists/schemas';
import { recordNewStamps, recordStampsBefore } from '../checklists/stamps';
import { IdempotencyKeyReusedError, NotFoundError, ValidationError } from '../errors';
import { defineOperation } from '../operation';
import type { ExpenseRecord, Ports, SavingsRecord, TripRecord } from '../ports';
import { idempotencyKeySchema, loadTripFor } from '../trips/operations';
import { tripIdSchema } from '../trips/schemas';
import { guessOf, planOf } from './plan';
import {
  budgetChangeSchema,
  budgetSchema,
  expenseChangeSchema,
  expenseCreateFields,
  expenseFields,
  expenseListSchema,
  savingsFields,
  type ExpenseView,
} from './schemas';

const view = (value: Money) => ({ amount: toDecimalString(value), currency: value.currency });

function invalid(field: string, message: string): never {
  throw new ValidationError([{ field, code: 'custom', message }]);
}

/** A decimal in major units to money, or a field error: too many decimals for the currency, and so on. */
function parseMoney(amount: string, currency: string, field: string): Money {
  try {
    return fromDecimal(amount, currency);
  } catch (error) {
    if (error instanceof MoneyError) invalid(field, error.message);
    throw error;
  }
}

export function toExpenseView(record: ExpenseRecord, tripCurrency: string): ExpenseView {
  return {
    id: record.id,
    description: record.description,
    category: record.category as ExpenseCategory,
    status: record.status as ExpenseStatus,
    original: view(money(record.amountMinor, record.currency)),
    inTripCurrency: view(money(record.tripAmountMinor, tripCurrency)),
    fx:
      record.fxRate === null || record.fxSource === null || record.fxAsOf === null
        ? null
        : { rate: record.fxRate, source: record.fxSource, asOf: record.fxAsOf },
    guess: record.guess,
    paidBy: record.paidBy,
    destinationId: record.destinationId,
    createdAt: record.createdAt.toISOString(),
  };
}

/** Who paid must be someone on the trip: its owner or a member (ADR-0025). */
async function checkedPayer(
  trips: Pick<Ports['trips'], 'roleOf'>,
  trip: TripRecord,
  paidBy: string | null | undefined,
): Promise<string | null | undefined> {
  if (paidBy === undefined || paidBy === null) return paidBy;
  if (paidBy === trip.ownerId || (await trips.roleOf(trip.id, paidBy))) return paidBy;
  invalid('paidBy', 'Choose someone on this trip');
}

/** A cost's stop must be one of the trip's stops; null puts it on the whole trip, undefined keeps it. */
async function checkedStop(
  destinations: Pick<Ports['destinations'], 'listByTrip'>,
  trip: TripRecord,
  destinationId: string | null | undefined,
): Promise<string | null | undefined> {
  if (destinationId === undefined || destinationId === null) return destinationId;
  if ((await destinations.listByTrip(trip.id)).some((stop) => stop.id === destinationId)) {
    return destinationId;
  }
  invalid('destinationId', 'Choose one of this trip’s stops');
}

/**
 * What an expense stores from what was typed: the amount as typed, and the same cost in the trip's currency with the
 * provenance of the rate. The converted amount is always computed here, never taken from the client.
 */
function priceExpense(fields: z.output<typeof expenseFields>, tripCurrency: string, today: Date) {
  const original = parseMoney(fields.amount, fields.currency, 'amount');
  if (fields.currency === tripCurrency) {
    if (fields.fxRate) invalid('fxRate', 'No rate is needed: the cost is in the trip’s currency');
    return {
      amountMinor: original.amountMinor,
      tripAmountMinor: original.amountMinor,
      fxRate: null,
      fxSource: null,
      fxAsOf: null,
    };
  }
  if (!fields.fxRate)
    invalid('fxRate', `Give the rate to ${tripCurrency}: the cost is in ${fields.currency}`);
  const asOf = fields.fxAsOf ?? today.toISOString().slice(0, 10);
  let converted: Money;
  try {
    const rate = exchangeRate({
      id: 'manual',
      base: fields.currency,
      quote: tripCurrency,
      rate: fields.fxRate,
      source: 'manual',
      asOf: new Date(`${asOf}T00:00:00Z`),
    });
    converted = convert(original, rate).converted;
  } catch (error) {
    if (error instanceof MoneyError) invalid('fxRate', error.message);
    throw error;
  }
  // A cost too small to be worth one minor unit in the trip's currency would store as zero: refuse it.
  if (converted.amountMinor <= 0n)
    invalid('amount', 'That amount is worth less than the smallest unit of the trip’s currency');
  return {
    amountMinor: original.amountMinor,
    tripAmountMinor: converted.amountMinor,
    fxRate: fields.fxRate,
    fxSource: 'manual',
    fxAsOf: asOf,
  };
}

/** The parts of a guess as stored: one per category, in the trip's currency, adding up exactly to it. */
function checkedGuessLines(
  fields: z.output<typeof expenseCreateFields>,
  tripCurrency: string,
  guessMinor: bigint,
): ExpenseRecord['guessLines'] {
  const lines = fields.guessLines;
  if (!lines) return null;
  if (fields.guess !== true) invalid('guessLines', 'Only the rough guess has parts');
  if (fields.currency !== tripCurrency) {
    invalid('guessLines', 'The parts must be in the trip’s currency');
  }
  if (new Set(lines.map((line) => line.category)).size !== lines.length) {
    invalid('guessLines', 'Use each category once');
  }
  const amounts = lines.map((line) => parseMoney(line.amount, tripCurrency, 'guessLines'));
  if (sum(amounts, tripCurrency).amountMinor !== guessMinor) {
    invalid('guessLines', 'The parts must add up to the amount');
  }
  return lines.map((line, index) => ({
    category: line.category,
    amountMinor: amounts[index]!.amountMinor.toString(),
  }));
}

/** The budget of a trip: totals, and "can I afford it, and when?" from the savings plan rule. */
export function budgetOf(
  trip: TripRecord,
  expenses: readonly ExpenseRecord[],
  savings: SavingsRecord | null,
  today: Date,
) {
  const plan = planOf(trip, expenses, savings);
  const totals = tripTotals(plan);
  const sp = savingsPlan(plan, toLocalDate(today.toISOString().slice(0, 10)));
  const ceiling =
    savings?.ceilingMinor === null || savings?.ceilingMinor === undefined
      ? null
      : money(savings.ceilingMinor, trip.currency);
  const guess = guessOf(expenses, trip.currency);
  // A guess with parts counts in each part's category, not in the one it was stored under.
  const inCategory = (category: ExpenseCategory) => {
    let amount = totals.byCategory[category];
    if (!guess || guess.lines.length === 0) return amount;
    if (guess.record.category === category) amount = subtract(amount, guess.counted);
    const line = guess.lines.find((part) => part.category === category);
    return line ? add(amount, line.counted) : amount;
  };
  return {
    currency: trip.currency,
    total: view(totals.total),
    guess: guess
      ? {
          amount: view(guess.amount),
          counted: view(guess.counted),
          lines: guess.lines.map((line) => ({
            category: line.category,
            amount: view(line.amount),
            counted: view(line.counted),
          })),
        }
      : null,
    byCategory: EXPENSE_CATEGORIES.map((category) => ({
      category,
      amount: view(inCategory(category)),
    })),
    byStatus: EXPENSE_STATUSES.map((status) => ({ status, amount: view(totals.byStatus[status]) })),
    savings: {
      status: sp.status,
      saved: view(sp.saved),
      monthly: view(plan.savings.monthly),
      left: view(sp.left),
      progressBasisPoints: sp.progressBasisPoints,
      monthsNeeded: sp.monthsNeeded,
      readyMonth: sp.readyMonth,
      departure: sp.departure,
      departed: sp.departed,
      monthsUntilDeparture: sp.monthsUntilDeparture,
      monthlyNeeded: sp.monthlyNeeded === null ? null : view(sp.monthlyNeeded),
      onTime: sp.onTime,
      ceiling: ceiling === null ? null : view(ceiling),
      ceilingSlack: ceiling === null ? null : view(subtract(ceiling, totals.total)),
    },
  };
}

type Reads = Pick<Ports, 'trips' | 'expenses' | 'savings' | 'clock'>;

export function createGetBudget(deps: Reads) {
  return defineOperation({
    name: 'getBudget',
    kind: 'query',
    input: z.object({ tripId: tripIdSchema }),
    output: budgetSchema,
    async handler(actor, input) {
      const trip = await loadTripFor(deps.trips, actor, input.tripId, 'view');
      const [expenses, savings] = await Promise.all([
        deps.expenses.listByTrip(trip.id),
        deps.savings.find(trip.id),
      ]);
      return budgetOf(trip, expenses, savings, deps.clock.now());
    },
  });
}

export function createListExpenses(deps: Pick<Ports, 'trips' | 'expenses'>) {
  return defineOperation({
    name: 'listExpenses',
    kind: 'query',
    input: z.object({ tripId: tripIdSchema }),
    output: expenseListSchema,
    async handler(actor, input) {
      const trip = await loadTripFor(deps.trips, actor, input.tripId, 'view');
      const records = await deps.expenses.listByTrip(trip.id);
      return { expenses: records.map((record) => toExpenseView(record, trip.currency)) };
    },
  });
}

type Writes = Pick<Ports, 'unitOfWork' | 'clock' | 'ids'>;

export function createCreateExpense(deps: Writes) {
  return defineOperation({
    name: 'createExpense',
    kind: 'command',
    input: expenseCreateFields.extend({
      tripId: tripIdSchema,
      idempotencyKey: idempotencyKeySchema.optional(),
    }),
    output: expenseChangeSchema,
    async handler(actor, { idempotencyKey: key, ...input }) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        if (key !== undefined) {
          const start = await tx.idempotency.begin({
            ownerId: actor.userId,
            key,
            fingerprint: `createExpense ${canonicalJson(input)}`,
            createdAt: now,
          });
          if (start.state === 'mismatch') throw new IdempotencyKeyReusedError();
          // The answer to the first try was lost on the way: the same cost, not a second one.
          if (start.state === 'replay') return expenseChangeSchema.parse(start.response);
        }
        await recordStampsBefore(tx, trip, now);
        const priced = priceExpense(input, trip.currency, now);
        const paidBy = await checkedPayer(tx.trips, trip, input.paidBy);
        const destinationId = await checkedStop(tx.destinations, trip, input.destinationId);
        const guess = input.guess === true;
        if (guess && (await tx.expenses.listByTrip(trip.id)).some((expense) => expense.guess)) {
          invalid('guess', 'This trip already has a rough guess');
        }
        const record = await tx.expenses.insert({
          id: deps.ids.newId(),
          tripId: trip.id,
          category: input.category,
          status: input.status,
          description: input.description,
          currency: input.currency,
          guess,
          guessLines: checkedGuessLines(input, trip.currency, priced.tripAmountMinor),
          paidBy: paidBy ?? null,
          destinationId: destinationId ?? null,
          createdAt: now,
          ...priced,
        });
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'expense.create',
          entityType: 'trip',
          entityId: trip.id,
          // The category and the status are fixed words; amounts and descriptions are personal and stay out.
          metadata: { category: input.category, status: input.status },
        });
        const { newlyEarned } = await recordNewStamps(tx, trip, now);
        const view = { ...toExpenseView(record, trip.currency), stampsEarned: newlyEarned };
        if (key !== undefined) await tx.idempotency.complete(actor.userId, key, view);
        return view;
      });
    },
  });
}

/** A cost of another trip, or one that is missing, is the same "not found". */
async function loadOwnedExpense(
  tx: Pick<Ports, 'expenses'>,
  tripId: string,
  expenseId: string,
): Promise<ExpenseRecord> {
  const record = await tx.expenses.findById(expenseId);
  if (!record || record.tripId !== tripId) throw new NotFoundError();
  return record;
}

export function createUpdateExpense(deps: Writes) {
  return defineOperation({
    name: 'updateExpense',
    kind: 'command',
    input: expenseFields.extend({ tripId: tripIdSchema, expenseId: z.uuid() }),
    output: expenseChangeSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        const before = await loadOwnedExpense(tx, trip.id, input.expenseId);
        await recordStampsBefore(tx, trip, now);
        const priced = priceExpense(input, trip.currency, now);
        const paidBy = await checkedPayer(tx.trips, trip, input.paidBy);
        const destinationId = await checkedStop(tx.destinations, trip, input.destinationId);
        const record = await tx.expenses.update(
          input.expenseId,
          {
            category: input.category,
            status: input.status,
            description: input.description,
            currency: input.currency,
            ...(paidBy === undefined ? {} : { paidBy }),
            // Left out, the cost keeps its stop.
            ...(destinationId === undefined ? {} : { destinationId }),
            // A guess with another total no longer matches its parts.
            ...(priced.tripAmountMinor === before.tripAmountMinor ? {} : { guessLines: null }),
            ...priced,
          },
          now,
        );
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'expense.update',
          entityType: 'trip',
          entityId: trip.id,
          metadata: { category: input.category, status: input.status },
        });
        const { newlyEarned } = await recordNewStamps(tx, trip, now);
        return { ...toExpenseView(record, trip.currency), stampsEarned: newlyEarned };
      });
    },
  });
}

export function createDeleteExpense(deps: Writes) {
  return defineOperation({
    name: 'deleteExpense',
    kind: 'command',
    input: z.object({ tripId: tripIdSchema, expenseId: z.uuid() }),
    output: z.object({ stampsEarned: stampsEarnedSchema }),
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        await loadOwnedExpense(tx, trip.id, input.expenseId);
        await recordStampsBefore(tx, trip, now);
        await tx.expenses.delete(input.expenseId);
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'expense.delete',
          entityType: 'trip',
          entityId: trip.id,
          metadata: {},
        });
        // A smaller total can still earn a stamp (10% saved, or all of it); removing a cost never takes one back.
        const { newlyEarned } = await recordNewStamps(tx, trip, now);
        return { stampsEarned: newlyEarned };
      });
    },
  });
}

export function createUpdateSavings(deps: Writes) {
  return defineOperation({
    name: 'updateSavings',
    kind: 'command',
    input: savingsFields
      .extend({ tripId: tripIdSchema })
      .refine(
        (value) =>
          value.saved !== undefined || value.monthly !== undefined || value.ceiling !== undefined,
        {
          error: 'Provide at least one field to change',
        },
      ),
    output: budgetChangeSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        await recordStampsBefore(tx, trip, now);
        const savings = await tx.savings.upsert(
          trip.id,
          {
            savedMinor:
              input.saved === undefined
                ? undefined
                : parseMoney(input.saved, trip.currency, 'saved').amountMinor,
            monthlyMinor:
              input.monthly === undefined
                ? undefined
                : parseMoney(input.monthly, trip.currency, 'monthly').amountMinor,
            ceilingMinor:
              input.ceiling === undefined
                ? undefined
                : input.ceiling === null
                  ? null
                  : parseMoney(input.ceiling, trip.currency, 'ceiling').amountMinor,
          },
          now,
        );
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'savings.update',
          entityType: 'trip',
          entityId: trip.id,
          metadata: {
            fields: [
              input.saved === undefined ? '' : 'saved',
              input.monthly === undefined ? '' : 'monthly',
              input.ceiling === undefined ? '' : 'ceiling',
            ].filter(Boolean),
          },
        });
        const { newlyEarned } = await recordNewStamps(tx, trip, now);
        const expenses = await tx.expenses.listByTrip(trip.id);
        return { ...budgetOf(trip, expenses, savings, now), stampsEarned: newlyEarned };
      });
    },
  });
}

export type { Actor };
