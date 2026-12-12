import {
  isCommunityEnabled,
  isInterestListEnabled,
  isPipEnabled,
  isWaitlistEnabled,
} from './flags';
import { partnersFromEnv, type Partners } from './partners';

/** Bumped when a field changes meaning, so an old app build can tell. */
export const CLIENT_CONFIG_VERSION = 1;

/**
 * What the native apps need to know about this deployment (ADR-0038): which features are on and the partner ids
 * for partner links. The same values the web reads from its own environment, so the owner switches a feature
 * once, for the site and the apps. Nothing secret: flags and public partner ids only.
 */
export interface ClientConfig {
  readonly version: number;
  readonly features: {
    readonly pip: boolean;
    readonly community: boolean;
    readonly interestList: boolean;
    /** Waitlist mode (ADR-0045): no new accounts and no payments; the interest list stands in for both. */
    readonly waitlist: boolean;
  };
  readonly partners: Partners;
}

export function clientConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
  partners: Partners = partnersFromEnv(),
): ClientConfig {
  return {
    version: CLIENT_CONFIG_VERSION,
    features: {
      pip: isPipEnabled(env),
      community: isCommunityEnabled(env),
      interestList: isInterestListEnabled(env),
      waitlist: isWaitlistEnabled(env),
    },
    partners,
  };
}
