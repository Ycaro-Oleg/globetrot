import { loadOfferChoice, saveOfferChoice } from './offer';
import { writeJson } from './storage';

describe('the choice made on the offer', () => {
  it('keeps a plan or the pass through the sign-up, and nothing for the free plan', async () => {
    await saveOfferChoice({ kind: 'plan', plan: 'voyager', period: 'month' });
    expect(await loadOfferChoice()).toEqual({ kind: 'plan', plan: 'voyager', period: 'month' });
    await saveOfferChoice({ kind: 'pass' });
    expect(await loadOfferChoice()).toEqual({ kind: 'pass' });
    await saveOfferChoice({ kind: 'free' });
    expect(await loadOfferChoice()).toBeNull();
  });

  it('ignores a choice it cannot read', async () => {
    await writeJson('globetrot.offer.choice', { kind: 'plan', plan: 'gold', period: 'year' });
    expect(await loadOfferChoice()).toBeNull();
  });
});
