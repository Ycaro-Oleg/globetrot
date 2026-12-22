import {
  EMPTY_ANSWERS,
  homeCitiesFor,
  firstTripBody,
  monthsUntil,
  onboardingPlan,
  searchHomeCities,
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
    expect(monthsUntil('2027-06', today)).toBe(6);
    expect(monthsUntil('2026-11', today)).toBe(1);
  });

  it('promises a monthly amount the budget then calls enough', () => {
    const answers = { ...EMPTY_ANSWERS, destination: 'portugal', month: '2027-06' };
    const plan = onboardingPlan(answers, today, 'en');
    const months = BigInt(monthsUntil('2027-06', today));
    const { amountMinor = 0n } = plan?.monthly ?? {};
    expect(amountMinor * months).toBeGreaterThanOrEqual(plan?.estimate.amountMinor ?? 0n);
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
    // Brazilian Portuguese starts in reais until the person picks a currency (ADR-0043).
    expect(plan?.estimate.currency).toBe('BRL');
    expect(plan?.monthly?.amountMinor ?? 1n).toBeGreaterThan(0n);
    expect((plan?.monthly?.amountMinor ?? 1n) % 100n).toBe(0n);
    const brl = onboardingPlan(
      { ...EMPTY_ANSWERS, destination: 'portugal', month: '2027-06', currency: 'EUR' },
      today,
      'pt-BR',
    );
    expect(brl?.estimate.currency).toBe('EUR');
  });

  it('adds the way there when the person says where they leave from', () => {
    const answers = { ...EMPTY_ANSWERS, destination: 'portugal' };
    const without = onboardingPlan(answers, today, 'pt-BR');
    const withFlight = onboardingPlan({ ...answers, origin: 'sao-paulo' }, today, 'pt-BR');
    expect(withFlight!.estimate.amountMinor).toBeGreaterThan(without!.estimate.amountMinor);
    expect(firstTripBody({ ...answers, origin: 'sao-paulo' }, today, 'pt-BR', '')).toMatchObject({
      origin: 'sao-paulo',
      currency: 'BRL',
    });
  });

  it('lists the Brazilian departure cities first in Portuguese', () => {
    expect(homeCitiesFor('pt-BR')[0]?.countryCode).toBe('BR');
    expect(homeCitiesFor('en')[0]?.countryCode).not.toBe('BR');
  });

  it('finds a city by any of its words, in either language, without accents', () => {
    const ids = (query: string) => searchHomeCities(query, 'pt-BR').map((city) => city.id);
    expect(ids('sao pau')).toEqual(['sao-paulo']);
    expect(ids('JANEIRO')).toEqual(['rio-de-janeiro']);
    expect(ids('london')).toEqual(['london']);
    expect(ids('campinas')).toEqual([]);
    expect(ids(' ')).toHaveLength(homeCitiesFor('pt-BR').length);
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
