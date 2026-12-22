import { toLocalDate } from '@globetrot/domain';
import { countdownToday, localToday } from './today';

const day = (value: string) => toLocalDate(value);
const stops = [{ nights: 2 }, { nights: 3 }];

describe('countdownToday', () => {
  it('counts down before, travels from the first day to the last, then is back', () => {
    const at = (today: string) => countdownToday('2027-03-10', stops, undefined, day(today));
    expect(at('2027-03-08')).toMatchObject({ daysLeft: 2, phase: 'one-week' });
    expect(at('2027-03-10')).toMatchObject({ phase: 'travelling' });
    expect(at('2027-03-15')).toMatchObject({ phase: 'travelling' });
    expect(at('2027-03-16')).toMatchObject({ phase: 'back' });
  });

  it("keeps the server's tasks for the same phase, and moves on when the saved copy is from another day", () => {
    const server = { daysLeft: 3, phase: 'one-week' as const, tasks: ['packing'] };
    expect(countdownToday('2027-03-10', stops, server, day('2027-03-08'))).toEqual({
      daysLeft: 2,
      phase: 'one-week',
      tasks: ['packing'],
    });
    expect(countdownToday('2027-03-10', stops, server, day('2027-03-11'))?.phase).toBe(
      'travelling',
    );
    expect(countdownToday('2027-03-10', undefined, server, day('2027-03-11'))).toBe(server);
  });

  it('has nothing to count without a date, and reads the phone’s own day', () => {
    expect(countdownToday(null, stops, undefined, day('2027-03-11'))?.phase).toBeNull();
    expect(localToday(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });
});
