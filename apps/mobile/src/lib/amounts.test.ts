import { toDecimalString } from '@globetrot/domain';
import { monthlyStep, stepped, typedAmount, typedRate } from './amounts';

const typed = (text: string, currency = 'BRL') => {
  const value = typedAmount(text, currency);
  return value && toDecimalString(value);
};

describe('typed amounts', () => {
  it('reads what people type in Brazil and elsewhere', () => {
    expect(typed('1500')).toBe('1500.00');
    expect(typed('R$ 1.500')).toBe('1500.00');
    expect(typed('1.500,50')).toBe('1500.50');
    expect(typed('1,500.5')).toBe('1500.50');
    expect(typed('49,9')).toBe('49.90');
    expect(typed('1.234.567')).toBe('1234567.00');
    expect(typed('150.000', 'JPY')).toBe('150000');
    expect(typed('0')).toBe('0.00');
  });

  it('refuses what is not an amount in that currency', () => {
    for (const text of ['', 'abc', '-5', '1.2.3', '0,999']) expect(typed(text)).toBeNull();
    expect(typed('10,5', 'JPY')).toBeNull();
  });

  it('keeps every decimal of a rate', () => {
    expect(typedRate('5,432')).toBe('5.432');
    expect(typedRate('0')).toBeNull();
    expect(typedRate('')).toBeNull();
  });
});

describe('the monthly step', () => {
  it('is a round amount worth about the same in every currency', () => {
    expect(toDecimalString(monthlyStep('USD'))).toBe('25.00');
    expect(toDecimalString(monthlyStep('BRL'))).toBe('100.00');
    expect(Number(toDecimalString(monthlyStep('JPY')))).toBeGreaterThanOrEqual(2000);
    expect(Number(toDecimalString(monthlyStep('CLP')))).toBeGreaterThanOrEqual(5000);
    // No reference rate: a hundredth of the trip.
    expect(toDecimalString(monthlyStep('COP', typedAmount('9.000.000', 'COP')!))).toBe('50000.00');
  });

  it('lands on round amounts and stops at zero', () => {
    const step = monthlyStep('BRL');
    const at = (text: string) => typedAmount(text, 'BRL')!;
    expect(toDecimalString(stepped(at('437'), step, 1))).toBe('500.00');
    expect(toDecimalString(stepped(at('437'), step, -1))).toBe('400.00');
    expect(toDecimalString(stepped(at('500'), step, -1))).toBe('400.00');
    expect(toDecimalString(stepped(at('50'), step, -1))).toBe('0.00');
    expect(toDecimalString(stepped(at('0'), step, -1))).toBe('0.00');
  });
});
