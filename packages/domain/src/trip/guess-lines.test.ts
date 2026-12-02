import { describe, expect, it } from 'vitest';
import { money } from '../money';
import { guessLinesLeft, type GuessLine } from './totals';
import type { ExpenseCategory } from './types';

const usd = (amount: number) => money(BigInt(amount), 'USD');
const LINES: readonly GuessLine[] = [
  { category: 'flights', amount: usd(1400) },
  { category: 'stay', amount: usd(600) },
  { category: 'buffer', amount: usd(250) },
];

/** What each line still counts for once these real costs are in the trip, and the trip's total. */
function after(costs: Partial<Record<ExpenseCategory, number>>, lines = LINES) {
  const left = guessLinesLeft(lines, (category) => usd(costs[category] ?? 0)).map((part) =>
    Number(part.amountMinor),
  );
  const total = [...left, ...Object.values(costs)].reduce((sum, part) => sum + part, 0);
  return { left, total };
}

describe('what each part of the guess still counts for', () => {
  it('is the whole line before any real cost', () => {
    expect(after({})).toEqual({ left: [1400, 600, 250], total: 2250 });
  });

  it('takes a real cost out of its own line, and the total stays', () => {
    expect(after({ flights: 1000 })).toEqual({ left: [400, 600, 250], total: 2250 });
  });

  it('raises the total by what a real cost goes past its line, and keeps the buffer', () => {
    expect(after({ stay: 900 })).toEqual({ left: [1400, 0, 250], total: 2550 });
  });

  it('takes a cost with no line out of the buffer, then raises the total', () => {
    expect(after({ insurance: 100 })).toEqual({ left: [1400, 600, 150], total: 2250 });
    expect(after({ insurance: 100, shopping: 200 })).toEqual({ left: [1400, 600, 0], total: 2300 });
  });

  it('counts the way there once, by plane or by bus', () => {
    expect(after({ intercity_transport: 500 })).toEqual({ left: [900, 600, 250], total: 2250 });
    const bus: GuessLine[] = [
      { category: 'intercity_transport', amount: usd(300) },
      ...LINES.slice(1),
    ];
    expect(after({ flights: 200 }, bus)).toEqual({ left: [100, 600, 250], total: 1150 });
    const both: GuessLine[] = [{ category: 'intercity_transport', amount: usd(300) }, ...LINES];
    expect(after({ flights: 1500 }, both)).toEqual({ left: [300, 0, 600, 250], total: 2650 });
  });

  it('adds a cost on top when there is neither a line nor a buffer for it', () => {
    expect(after({ insurance: 100 }, LINES.slice(0, 2))).toEqual({
      left: [1400, 600],
      total: 2100,
    });
  });

  it('has no lines when only the total is known', () => {
    expect(guessLinesLeft([], () => usd(0))).toEqual([]);
  });
});
