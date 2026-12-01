import {
  EMPTY_ANSWERS,
  firstTripBody,
  monthsUntil,
  onboardingPlan,
  upcomingMonths,
} from './onboarding';

const today = new Date('2026-11-30T12:00:00Z');

describe('onboarding plan', () => {
  it('lists the next twelve months, starting next month', () => {
    const months = upcomingMonths(today);
    expect(months).toHaveLength(12);
    expect(months[0]).toBe('2026-12');
    expect(months[11]).toBe('2027-11');
  });

  it('counts whole months, never less than one', () => {
    expect(monthsUntil('2027-06', today)).toBe(7);
    expect(monthsUntil('2026-11', today)).toBe(1);
  });

  it('has no plan without a destination from the catalog', () => {
    expect(onboardingPlan(EMPTY_ANSWERS, today, 'en')).toBeNull();
    expect(onboardingPlan({ ...EMPTY_ANSWERS, destination: 'atlantis' }, today, 'en')).toBeNull();
  });

  it('builds the estimate in the chosen currency and rounds the monthly amount up to a whole unit', () => {
    const plan = onboardingPlan(
      { ...EMPTY_ANSWERS, destination: 'portugal', month: '2027-06' },
      today,
      'pt-BR',
    );
    expect(plan?.destinationName).toBe('Portugal');
    expect(plan?.estimate.currency).toBe('USD');
    expect(plan?.monthly?.amountMinor ?? 1n).toBeGreaterThan(0n);
    expect((plan?.monthly?.amountMinor ?? 1n) % 100n).toBe(0n);
    const brl = onboardingPlan(
      { ...EMPTY_ANSWERS, destination: 'portugal', month: '2027-06', currency: 'BRL' },
      today,
      'pt-BR',
    );
    expect(brl?.estimate.currency).toBe('BRL');
  });

  it('turns the answers into the first trip, with the monthly amount only when a month was picked', () => {
    const body = firstTripBody(
      { ...EMPTY_ANSWERS, destination: 'japan' },
      today,
      'en',
      '≈ estimate',
    );
    expect(body).toMatchObject({ destination: 'japan', days: 10, currency: 'USD', locale: 'en' });
    expect(body).not.toHaveProperty('monthly');
    expect(firstTripBody(EMPTY_ANSWERS, today, 'en', '')).toBeNull();
  });
});
