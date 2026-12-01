/**
 * The interest list (ADR-0037, docs/product/business-rules.md#interest-list): visitors without an account who
 * asked to hear from Globetrot, with double opt-in. Pure rules only; storage and email live elsewhere.
 */

/** Where the form was. */
export const INTEREST_SOURCES = ['landing', 'itinerary'] as const;
export type InterestSource = (typeof INTEREST_SOURCES)[number];

export const INTEREST_LIST = {
  /** How long a confirmation link works. */
  confirmHours: 48,
  /** Unconfirmed entries are deleted this long after they were made. */
  pendingDays: 7,
  /** Confirmation emails one address may receive in 24 hours. */
  confirmEmailsPerDay: 3,
  /**
   * The consent text the person agreed to: `2026-11-27` is the wording the owner approved that day ("news about
   * Globetrot and trip-planning tips, at most 2 emails a month, unsubscribe in one click"). Bump it in the same
   * change as any new consent copy, so every entry says which wording it accepted.
   */
  consentVersion: '2026-11-27',
} as const;

/** The form of an address that is stored and compared: trimmed and in lower case, nothing else changed. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Domains reserved for documentation and tests (RFC 2606, RFC 6761): never a real person. The metrics queries
 * apply the same lists in SQL (`packages/db/src/metrics-repository.ts`), so a change here changes both.
 */
export const RESERVED_TEST_DOMAINS = ['example.com', 'example.org', 'example.net'] as const;
/** Top-level labels reserved for tests: `*.test`, `*.example`, `*.invalid`. */
export const RESERVED_TEST_TOP_LEVEL = ['test', 'example', 'invalid'] as const;

const RESERVED_DOMAINS = new Set<string>(RESERVED_TEST_DOMAINS);
const RESERVED_TOP_LEVEL = new Set<string>(RESERVED_TEST_TOP_LEVEL);

/** The part after the last `@`, normalized. */
const domainOf = (email: string) => normalizeEmail(email).split('@').pop() ?? '';

/** True for an address on a reserved test domain (`example.com`, `*.test`, …). */
export function isReservedTestAddress(email: string): boolean {
  const domain = domainOf(email);
  if (RESERVED_DOMAINS.has(domain)) return true;
  const top = domain.split('.').pop() ?? '';
  return RESERVED_TOP_LEVEL.has(top);
}

/**
 * The internal-account rule (#202) beyond the reserved test domains, which always apply: exact addresses (the
 * team's `ADMIN_EMAILS` and the exact entries of `METRICS_EXCLUDED_EMAILS`) and whole domains (its `*@domain`
 * entries). Everything is trimmed and in lower case.
 */
export interface InternalAddressRule {
  readonly addresses: readonly string[];
  readonly domains: readonly string[];
}

export const NO_INTERNAL_ADDRESSES: InternalAddressRule = { addresses: [], domains: [] };

const DOMAIN = '[a-z0-9-]+(\\.[a-z0-9-]+)*';
const EXACT_ADDRESS = new RegExp(`^[^\\s@,*]+@${DOMAIN}$`);
const WHOLE_DOMAIN = new RegExp(`^\\*@${DOMAIN}$`);

/**
 * Reads `METRICS_EXCLUDED_EMAILS`: comma-separated exact addresses or `*@domain` (that domain exactly, not its
 * subdomains). Empty items are skipped. `null` when an item is neither, so a typo never silently counts the team.
 */
export function parseExcludedEmails(raw: string | undefined): InternalAddressRule | null {
  const addresses: string[] = [];
  const domains: string[] = [];
  for (const item of (raw ?? '').split(',')) {
    const value = normalizeEmail(item);
    if (!value) continue;
    if (WHOLE_DOMAIN.test(value)) domains.push(value.slice(2));
    else if (EXACT_ADDRESS.test(value)) addresses.push(value);
    else return null;
  }
  return { addresses, domains };
}

/** The whole rule from `ADMIN_EMAILS` and the parsed `METRICS_EXCLUDED_EMAILS`. */
export function internalAddressRule(
  adminEmails: readonly string[],
  excluded: InternalAddressRule = NO_INTERNAL_ADDRESSES,
): InternalAddressRule {
  return {
    addresses: [...new Set([...adminEmails.map(normalizeEmail), ...excluded.addresses])],
    domains: [...new Set(excluded.domains)],
  };
}

/**
 * An internal address never counts in the numbers: one of the rule's addresses or domains, or a reserved test
 * domain. Entries sent with `internal: true` are internal too; that is the caller's to add.
 */
export function isInternalAddress(email: string, rule: InternalAddressRule): boolean {
  const normal = normalizeEmail(email);
  return (
    rule.addresses.includes(normal) ||
    rule.domains.includes(domainOf(normal)) ||
    isReservedTestAddress(normal)
  );
}
