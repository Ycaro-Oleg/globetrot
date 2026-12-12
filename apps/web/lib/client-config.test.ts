import { describe, expect, it } from 'vitest';
import { clientConfig } from './client-config';
import { NO_PARTNERS } from './partners';

describe('clientConfig', () => {
  it('turns features on only for the exact value true, like the web', () => {
    const config = clientConfig(
      { FEATURE_PIP: 'true', FEATURE_COMMUNITY: 'yes', FEATURE_INTEREST_LIST: undefined },
      NO_PARTNERS,
    );
    expect(config.features).toEqual({
      pip: true,
      community: false,
      interestList: false,
      waitlist: false,
    });
    expect(clientConfig({ FEATURE_WAITLIST: 'true' }, NO_PARTNERS).features).toMatchObject({
      interestList: true,
      waitlist: true,
    });
    expect(config.version).toBe(1);
  });

  it('passes partner ids through and nothing else', () => {
    const partners = { ...NO_PARTNERS, booking: 'aid-1' };
    expect(Object.keys(clientConfig({}, partners)).sort()).toEqual([
      'features',
      'partners',
      'version',
    ]);
    expect(clientConfig({}, partners).partners.booking).toBe('aid-1');
  });
});
