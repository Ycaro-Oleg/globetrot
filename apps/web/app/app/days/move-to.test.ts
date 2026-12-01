import { describe, expect, it } from 'vitest';
import { isApplePlatform, moveKeyIntent } from './move-to';

const key = (
  name: string,
  modifiers: Partial<{ alt: boolean; ctrl: boolean; meta: boolean }> = {},
) => ({
  key: name,
  altKey: modifiers.alt ?? false,
  ctrlKey: modifiers.ctrl ?? false,
  metaKey: modifiers.meta ?? false,
});

describe('moveKeyIntent', () => {
  it.each(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])(
    'only browses the days on %s (Windows, Linux): nothing moves on the first key press',
    (name) => {
      expect(moveKeyIntent(key(name), false)).toBe('browse');
    },
  );

  it('browses with type-ahead letters and digits', () => {
    expect(moveKeyIntent(key('d'), false)).toBe('browse');
    expect(moveKeyIntent(key('2'), false)).toBe('browse');
  });

  it('moves on Enter and forgets the pick on Escape', () => {
    expect(moveKeyIntent(key('Enter'), false)).toBe('choose');
    expect(moveKeyIntent(key('Escape'), false)).toBe('cancel');
    expect(moveKeyIntent(key('Enter'), true)).toBe('choose');
  });

  it('treats the keys that open the options list as an explicit choice to come', () => {
    expect(moveKeyIntent(key('ArrowDown', { alt: true }), false)).toBe('open');
    expect(moveKeyIntent(key(' '), false)).toBe('open');
    expect(moveKeyIntent(key('F4'), false)).toBe('open');
    // On Apple systems the up and down arrows open the list.
    expect(moveKeyIntent(key('ArrowDown'), true)).toBe('open');
    expect(moveKeyIntent(key('ArrowUp'), true)).toBe('open');
  });

  it('ignores Tab and shortcuts', () => {
    expect(moveKeyIntent(key('Tab'), false)).toBeNull();
    expect(moveKeyIntent(key('z', { ctrl: true }), false)).toBeNull();
    expect(moveKeyIntent(key('z', { meta: true }), true)).toBeNull();
  });
});

describe('isApplePlatform', () => {
  it('knows Apple systems from the platform string', () => {
    expect(isApplePlatform('MacIntel')).toBe(true);
    expect(isApplePlatform('iPhone')).toBe(true);
    expect(isApplePlatform('Win32')).toBe(false);
    expect(isApplePlatform('Linux x86_64')).toBe(false);
  });
});
