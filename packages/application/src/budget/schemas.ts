import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  EXPENSE_DESCRIPTION_MAX_LENGTH,
} from '@globetrot/domain';
import { z } from 'zod';
import { stampsEarnedSchema } from '../checklists/schemas';
import { currencySchema, dateSchema } from '../trips/schemas';

/** A plain positive decimal in major units ("12.50"). Precision per currency is checked when it is used. */
const decimal = z
  .string()
  .regex(/^\d{1,15}(\.\d{1,8})?$/, { error: 'Use a plain number such as 12.50' });

export const amountSchema = decimal
  .refine((value) => /[1-9]/.test(value), { error: 'The amount must be more than zero' })
  .meta({ description: 'Major units as a decimal string.', example: '1250.00' });

/** Zero or more, for savings. */
export const nonNegativeAmountSchema = decimal.meta({
  description: 'Major units as a decimal string, zero allowed.',
  example: '300.00',
});

export const expenseFields = z.object({
  description: z
    .string()
    .trim()
    .min(1)
    .max(EXPENSE_DESCRIPTION_MAX_LENGTH)
    .meta({ example: 'Flights to Tokyo' }),
  category: z.enum(EXPENSE_CATEGORIES),
  status: z
    .enum(EXPENSE_STATUSES)
    .meta({ description: 'estimate (≈), confirmed (✓), paid (●) or unknown (?).' }),
  amount: amountSchema,
  currency: currencySchema,
  fxRate: decimal
    .refine((value) => /[1-9]/.test(value), { error: 'The rate must be more than zero' })
    .nullable()
    .optional()
    .meta({
      description:
        'Required when `currency` is not the trip’s: how much of the trip’s currency 1 unit of `currency` is worth.',
      example: '0.0065',
    }),
  fxAsOf: dateSchema
    .nullable()
    .optional()
    .meta({ description: 'The day the rate was taken. Defaults to today.' }),
  paidBy: z.string().min(1).max(64).nullable().optional().meta({
    description:
      'On a trip planned together, who paid it: the owner’s or a member’s user id (ADR-0025). Null clears it.',
  }),
  destinationId: z
    .uuid()
    .nullable()
    .optional()
    .meta({
      description:
        'The stop the cost belongs to (one of the trip’s stops), or null for the whole trip. Left out on a replace, ' +
        'the cost keeps its stop. A `stay` cost on a stop gives that stop a bed for the `stays` stamp.',
    }),
});

/** Adding a cost: the same fields, plus whether it is the trip's rough guess (the onboarding sends it). */
export const expenseCreateFields = expenseFields.extend({
  guess: z
    .boolean()
    .optional()
    .meta({
      description:
        'True for the rough guess of the whole trip (at most one per trip). It counts minus every other cost, never ' +
        'below zero, so real costs replace it instead of adding on top.',
    }),
  guessLines: z
    .array(z.object({ category: z.enum(EXPENSE_CATEGORIES), amount: amountSchema }))
    .min(1)
    .max(EXPENSE_CATEGORIES.length)
    .optional()
    .meta({
      description:
        'Only with `guess: true` and in the trip’s currency: the parts of the guess, one per category, adding up ' +
        'exactly to `amount`. The budget then shows them, and the totals by category count them.',
    }),
});

export const moneySchema = z.object({
  amount: z.string().meta({ description: 'Major units, exact.', example: '1250.00' }),
  currency: z.string(),
});

export const expenseSchema = z.object({
  id: z.uuid(),
  description: z.string(),
  category: z.enum(EXPENSE_CATEGORIES),
  status: z.enum(EXPENSE_STATUSES),
  /** What was typed. */
  original: moneySchema,
  /** The same cost in the trip's currency. */
  inTripCurrency: moneySchema,
  /** Provenance of the conversion, or null when the cost was in the trip's own currency. */
  fx: z.object({ rate: z.string(), source: z.string(), asOf: z.string() }).nullable(),
  /** The trip's rough guess: see `BudgetView.guess` for what it still counts for. */
  guess: z.boolean(),
  /** Who paid it (a user id), or null. */
  paidBy: z.string().nullable(),
  /** The stop it belongs to, or null for the whole trip. */
  destinationId: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type ExpenseView = z.infer<typeof expenseSchema>;

/** A cost after a change, with the readiness stamps the change earned for the very first time. */
export const expenseChangeSchema = expenseSchema.extend({ stampsEarned: stampsEarnedSchema });

export const expenseListSchema = z.object({ expenses: z.array(expenseSchema) });

export const savingsFields = z.object({
  saved: nonNegativeAmountSchema
    .optional()
    .meta({ description: 'Already set aside, in the trip’s currency.' }),
  monthly: nonNegativeAmountSchema
    .optional()
    .meta({ description: 'Planned monthly amount, in the trip’s currency.' }),
  ceiling: nonNegativeAmountSchema.nullable().optional().meta({
    description: 'The most the trip should cost, in the trip’s currency; null clears it.',
  }),
});

export const budgetSchema = z.object({
  currency: z.string(),
  total: moneySchema,
  /**
   * The rough guess and what it still counts for in the total (the guess minus every other cost, never below zero).
   * Null when the trip has no guess. `lines` are its parts, each with what it still counts for; empty when only the
   * total is known.
   */
  guess: z
    .object({
      amount: moneySchema,
      counted: moneySchema,
      lines: z.array(
        z.object({
          category: z.enum(EXPENSE_CATEGORIES),
          amount: moneySchema,
          counted: moneySchema,
        }),
      ),
    })
    .nullable(),
  byCategory: z.array(z.object({ category: z.enum(EXPENSE_CATEGORIES), amount: moneySchema })),
  byStatus: z.array(z.object({ status: z.enum(EXPENSE_STATUSES), amount: moneySchema })),
  savings: z.object({
    status: z.enum(['no-costs', 'fully-saved', 'saving']),
    saved: moneySchema,
    monthly: moneySchema,
    left: moneySchema,
    /** 0 to 10 000. */
    progressBasisPoints: z.number().int(),
    monthsNeeded: z.number().int().nullable(),
    /** `YYYY-MM`, when the goal is reached at the current monthly amount. */
    readyMonth: z.string().nullable(),
    departure: z.string().nullable(),
    departed: z.boolean(),
    monthsUntilDeparture: z.number().int().nullable(),
    monthlyNeeded: moneySchema.nullable(),
    onTime: z.boolean().nullable(),
    /** The trip ceiling, or null when none is set. */
    ceiling: moneySchema.nullable(),
    /** ceiling − total: positive is slack, negative is over the ceiling. Null without a ceiling. */
    ceilingSlack: moneySchema.nullable(),
  }),
});
export type BudgetView = z.infer<typeof budgetSchema>;

/** The budget after a savings change, with the stamps the change earned for the very first time. */
export const budgetChangeSchema = budgetSchema.extend({ stampsEarned: stampsEarnedSchema });
