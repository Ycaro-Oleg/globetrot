import { describe, expect, it } from 'vitest';
import type { BillingView } from '../../../lib/billing';
import { canOfferPass } from './pass-offer';

const billing = (patch: Partial<BillingView>) =>
  ({ access: 'trial', passes: [], ...patch }) as unknown as BillingView;
const trip = { id: 't-1', role: 'owner' };

describe('the trip pass offered after an answer (ADR-0044)', () => {
  it('is for the trip’s owner in the free week or on the free plan', () => {
    expect(canOfferPass(billing({ access: 'trial' }), trip)).toBe(true);
    expect(canOfferPass(billing({ access: 'free' }), trip)).toBe(true);
    expect(canOfferPass(billing({}), { ...trip, role: 'editor' })).toBe(false);
    expect(canOfferPass(null, trip)).toBe(false);
  });

  it('is not shown to someone who already pays, for this trip or for all of them', () => {
    expect(canOfferPass(billing({ access: 'explorer' }), trip)).toBe(false);
    expect(canOfferPass(billing({ access: 'voyager' }), trip)).toBe(false);
    const passes = [{ tripId: 't-1', validUntil: '2027-01-01' }] as BillingView['passes'];
    expect(canOfferPass(billing({ passes }), trip)).toBe(false);
    expect(canOfferPass(billing({ passes }), { ...trip, id: 't-2' })).toBe(true);
  });
});
