import { describe, expect, it } from 'vitest';
import { toLocalDate } from '../time/local-date';
import { departurePlan, freeDepartureSteps, leavesCountry } from './departure';

const plan = (patch: Partial<Parameters<typeof departurePlan>[0]> = {}) =>
  departurePlan({
    startDate: toLocalDate('2027-07-01'),
    today: toLocalDate('2027-04-01'),
    abroad: false,
    done: new Set(),
    ...patch,
  });

describe('the plan until departure (ADR-0044)', () => {
  it('counts each date back from the first day, in order', () => {
    const steps = plan({ abroad: true });
    expect(steps[0]).toMatchObject({ key: 'passport', dueOn: '2027-01-02', due: true });
    expect(steps.find((step) => step.key === 'flights')).toMatchObject({
      dueOn: '2027-04-17',
      due: false,
    });
    expect(steps.at(-1)).toMatchObject({ key: 'offline', dueOn: '2027-06-30' });
    expect(steps.map((step) => step.dueOn)).toEqual(steps.map((step) => step.dueOn).toSorted());
  });

  it('asks for no passport, vaccine or travel eSIM inside the country', () => {
    expect(plan().map((step) => step.key)).toEqual([
      'flights',
      'stays',
      'transfers',
      'documents',
      'packing',
      'checkin',
      'offline',
    ]);
  });

  it('is empty once the trip begins', () => {
    expect(plan({ today: toLocalDate('2027-07-01') })).toEqual([]);
  });

  it('shows the free plan what is done and the next step only', () => {
    const steps = freeDepartureSteps(plan({ done: new Set(['flights']) }));
    expect(steps.map((step) => step.key)).toEqual(['flights', 'stays']);
    expect(freeDepartureSteps(plan()).map((step) => step.key)).toEqual(['flights']);
  });

  it('tells a trip inside the country from one abroad', () => {
    expect(leavesCountry(['BR', 'BR'], 'BR', 'USD')).toBe(false);
    expect(leavesCountry(['BR', 'AR'], 'BR', 'BRL')).toBe(true);
    expect(leavesCountry(['BR'], null, 'BRL')).toBe(false);
    expect(leavesCountry(['PT'], null, 'EUR')).toBe(true);
    expect(leavesCountry([], 'BR', 'BRL')).toBe(true);
    expect(leavesCountry([null], 'BR', 'BRL')).toBe(true);
  });
});
