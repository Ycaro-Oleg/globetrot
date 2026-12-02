import { parseAmount } from '@globetrot/client-core';
import type { Money } from '@globetrot/domain';

/**
 * An amount the way people write it in their language, thousands separator included: "1.500" and "1.500,50" in
 * Portuguese, "1,500" and "1,500.50" in English. Null when it is not an amount.
 */
export function parseTypedAmount(text: string, currency: string, locale: string): Money | null {
  const thousands = locale.startsWith('pt') ? /\.(?=\d{3}(?:\D|$))/g : /,(?=\d{3}(?:\D|$))/g;
  return parseAmount(text.replace(thousands, ''), currency);
}
