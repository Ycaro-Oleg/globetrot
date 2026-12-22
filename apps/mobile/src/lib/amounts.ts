/** Amounts as people type them on the phone, and the step the monthly amount moves by. Always `Money` underneath. */
import { parseAmount } from '@globetrot/client-core';
import {
  fromDecimal,
  minorUnitExponent,
  money,
  suggestReferenceRate,
  toCurrencyCode,
  toDecimalString,
  type Money,
} from '@globetrot/domain';

/** An amount from the API (`{amount, currency}`) as `Money`. */
export const asMoney = (value: { amount: string; currency: string }): Money =>
  fromDecimal(value.amount, value.currency);

/**
 * What someone typed as an amount, or null. Takes "1500", "R$ 1.500", "1.500,50" and "1,500.50": a mark followed by
 * exactly three digits groups thousands (nobody types a price with three decimals), the last other one is the decimal.
 */
export function typedAmount(text: string, currency: string): Money | null {
  const typed = text.replace(/[^\d.,-]/g, '');
  if (!/^\d[\d.,]*$/.test(typed)) return null;
  const last = Math.max(typed.lastIndexOf('.'), typed.lastIndexOf(','));
  if (last < 0) return parseAmount(typed, currency);
  const mark = typed[last]!;
  const whole = typed.slice(0, last).replace(/[.,]/g, '');
  const rest = typed.slice(last + 1);
  const repeated = typed.indexOf(mark) !== last;
  const groups =
    rest.length === 3 &&
    !/^0+$/.test(whole) &&
    (repeated || !/[.,]/.test(typed.slice(0, last))) &&
    exponentOf(currency) < 3;
  if (groups) return parseAmount(`${whole}${rest}`, currency);
  return repeated ? null : parseAmount(rest ? `${whole}.${rest}` : whole, currency);
}

function exponentOf(currency: string): number {
  try {
    return minorUnitExponent(toCurrencyCode(currency));
  } catch {
    return 2;
  }
}

/** A typed exchange rate as the API takes it ("5,43" is "5.43"), or null. */
export function typedRate(text: string): string | null {
  const rate = text.trim().replace(',', '.');
  return /^\d{1,15}(\.\d{1,8})?$/.test(rate) && Number(rate) > 0 ? rate : null;
}

/** About what one tap should add in dollars; the step is the round number below it in the trip's currency. */
const STEP_USD = 25;

/**
 * One tap on the monthly amount: US$ 25, R$ 100, ¥ 2,500... never "50 of anything". A currency without a reference
 * rate takes about a hundredth of the trip's total.
 */
export function monthlyStep(currency: string, total?: Money): Money {
  const rate = suggestReferenceRate(currency);
  const exponent = exponentOf(currency);
  const hundredth = total ? Number(toDecimalString(total)) / 100 : 0;
  const target =
    currency === 'USD'
      ? STEP_USD
      : rate
        ? STEP_USD * Number(rate.rate)
        : hundredth >= 1
          ? hundredth
          : exponent === 0
            ? 10_000
            : STEP_USD;
  const power = 10 ** Math.floor(Math.log10(target));
  const round = [5, 2.5, 2, 1].find((n) => n * power <= target)! * power;
  return fromDecimal(String(Math.max(1, Math.round(round))), currency);
}

/** The next round amount up or down, never below zero: from 437 with a step of 100, 500 or 400. */
export function stepped(current: Money, step: Money, direction: 1 | -1): Money {
  const { amountMinor: value } = current;
  const { amountMinor: by } = step;
  const next =
    direction === 1 ? (value / by + 1n) * by : value % by === 0n ? value - by : (value / by) * by;
  return money(next < 0n ? 0n : next, current.currency);
}
