/**
 * What a key pressed on a closed "Move to" select means (#255). On Windows and Linux an arrow key on a closed select
 * changes its value and fires `change` at once, so a place would move on the first key press. Instead the arrows
 * (and type-ahead) only browse the days, Enter (or leaving the control) moves the place to the one picked, and
 * Escape puts the control back.
 *
 * - `browse`: the next `change` only picks a day.
 * - `choose`: move to the day picked.
 * - `cancel`: forget the day picked.
 * - `open`: the key opens the options list (Alt+arrow, Space, F4, or an up/down arrow on Apple systems). A choice
 *   made in that list is explicit, so its `change` moves the place at once, as a click does.
 * - `null`: nothing to do with moving (Tab, shortcuts).
 */
export type MoveKeyIntent = 'browse' | 'choose' | 'cancel' | 'open' | null;

export interface MoveKey {
  readonly key: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

const BROWSE_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

export function moveKeyIntent(event: MoveKey, apple: boolean): MoveKeyIntent {
  if (event.key === 'Enter') return 'choose';
  if (event.key === 'Escape') return 'cancel';
  if (event.altKey || event.key === ' ' || event.key === 'F4') return 'open';
  if (event.ctrlKey || event.metaKey) return null;
  if (apple && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) return 'open';
  if (BROWSE_KEYS.has(event.key)) return 'browse';
  // Type-ahead: a letter or digit jumps to the matching option.
  if (event.key.length === 1) return 'browse';
  return null;
}

/** Apple systems open a select's list on an up or down arrow instead of changing its value. */
export const isApplePlatform = (platform: string) => /Mac|iPhone|iPad|iPod/i.test(platform);
