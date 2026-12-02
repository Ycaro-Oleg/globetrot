import { toDecimalString } from '@globetrot/domain';
import { describe, expect, it } from 'vitest';
import { parseTypedAmount } from './typed-amount';

const typed = (text: string, locale: string) => {
  const value = parseTypedAmount(text, 'BRL', locale);
  return value && toDecimalString(value);
};

describe('an amount as people type it', () => {
  it('reads a thousand with its separator, never as one', () => {
    expect(typed('1.000', 'pt-BR')).toBe('1000.00');
    expect(typed('12.500,50', 'pt-BR')).toBe('12500.50');
    expect(typed('1,000', 'en')).toBe('1000.00');
    expect(typed('12,500.50', 'en')).toBe('12500.50');
  });

  it('keeps plain numbers and either decimal mark', () => {
    expect(typed('1500', 'pt-BR')).toBe('1500.00');
    expect(typed('99,9', 'pt-BR')).toBe('99.90');
    expect(typed('99.9', 'pt-BR')).toBe('99.90');
  });

  it('answers null for anything else', () => {
    for (const text of ['', 'abc', '-5', '1,2,3']) expect(typed(text, 'pt-BR')).toBeNull();
  });
});
