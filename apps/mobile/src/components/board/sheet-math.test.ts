import { landing, sheetTops, step } from './sheet-math';

describe('the route sheet', () => {
  const tops = sheetTops(800, 88, 110);

  it('rests under the header, at half the screen and at its own header', () => {
    expect(tops).toEqual({ full: 88, half: 416, peek: 690 });
  });

  it('keeps the positions in order on a small screen with large text', () => {
    const small = sheetTops(560, 88, 330);
    expect(small.full).toBeLessThanOrEqual(small.half);
    expect(small.half).toBeLessThanOrEqual(small.peek);
  });

  it('lands on the nearest position, and a flick carries it further', () => {
    expect(landing(430, 0, tops)).toBe('half');
    expect(landing(430, -1500, tops)).toBe('full');
    expect(landing(430, 1500, tops)).toBe('peek');
    expect(landing(120, 200, tops)).toBe('full');
  });

  it('goes one position at a time with the buttons', () => {
    expect(step('peek', 1)).toBe('half');
    expect(step('half', 1)).toBe('full');
    expect(step('full', 1)).toBe('full');
    expect(step('peek', -1)).toBe('peek');
  });
});
