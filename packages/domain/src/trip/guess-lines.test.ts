import { describe, expect, it } from 'vitest';
import { money, sum } from '../money';
import { guessLinesLeft, guessRemainder, type GuessLine } from './totals';
import type { ExpenseCategory } from './types';

const usd = (amount: number) => money(BigInt(amount), 'USD');
const LINES: readonly GuessLine[] = [
  { category: 'flights', amount: usd(1400) },
  { category: 'stay', amount: usd(600) },
  { category: 'food', amount: usd(500) },
  { category: 'buffer', amount: usd(250) },
];

/** What each line still counts for once these real costs are in the trip. */
function left(costs: Partial<Record<ExpenseCategory, number>>, lines = LINES) {
  const guess = sum(
    lines.map((line) => line.amount),
    'USD',
  );
  const others = usd(Object.values(costs).reduce((total, cost) => total + cost, 0));
  const counted = guessRemainder(guess, others);
  const parts = guessLinesLeft(lines, (category) => usd(costs[category] ?? 0), counted);
  // Whatever the costs, the lines add up to what the guess counts.
  if (lines.length > 0) expect(sum(parts, 'USD')).toEqual(counted);
  return parts.map((part) => Number(part.amountMinor));
}

describe('what each part of the guess still counts for', () => {
  it('is the whole line before any real cost', () => {
    expect(left({})).toEqual([1400, 600, 500, 250]);
  });

  it('takes a real cost out of its own line', () => {
    expect(left({ flights: 1000 })).toEqual([400, 600, 500, 250]);
  });

  it('takes what goes past a line out of the buffer', () => {
    expect(left({ flights: 1600 })).toEqual([0, 600, 500, 50]);
  });

  it('then takes it out of the other lines in proportion, to the cent', () => {
    expect(left({ flights: 1400, insurance: 800 })).toEqual([0, 300, 250, 0]);
    expect(left({ flights: 1400, insurance: 801 })).toEqual([0, 299, 250, 0]);
  });

  it('counts nothing once real costs cover the guess', () => {
    expect(left({ flights: 5000 })).toEqual([0, 0, 0, 0]);
  });

  it('has no lines when only the total is known', () => {
    expect(guessLinesLeft([], () => usd(0), usd(900))).toEqual([]);
  });
});
