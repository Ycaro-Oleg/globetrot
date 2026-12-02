import { describe, expect, it } from 'vitest';
import {
  INTEREST_LIST,
  internalAddressRule,
  isInternalAddress,
  isReservedTestAddress,
  NO_INTERNAL_ADDRESSES,
  normalizeEmail,
  parseExcludedEmails,
} from './interest-list';

describe('normalizeEmail', () => {
  it('trims and lower-cases, and changes nothing else', () => {
    expect(normalizeEmail('  Ana.Maria+Trips@Mail.Example.COM ')).toBe(
      'ana.maria+trips@mail.example.com',
    );
  });
});

describe('isReservedTestAddress', () => {
  it.each([
    'someone@example.com',
    'someone@EXAMPLE.org',
    'someone@example.net',
    'someone@qa.test',
    'someone@anything.example',
    'someone@nowhere.invalid',
  ])('%s is reserved', (email) => {
    expect(isReservedTestAddress(email)).toBe(true);
  });

  it.each(['someone@example.com.br', 'someone@mail.testing', 'someone@sub.example.co'])(
    '%s is not reserved',
    (email) => {
      expect(isReservedTestAddress(email)).toBe(false);
    },
  );
});

describe('isInternalAddress', () => {
  const admins = internalAddressRule(['owner@team.dev']);
  it('is internal for an admin address, whatever its case', () => {
    expect(isInternalAddress(' Owner@Team.Dev ', admins)).toBe(true);
  });
  it.each([
    'qa@globetrot.test',
    'someone@example.com',
    'someone@example.org',
    'someone@example.net',
    'someone@shop.example',
    'someone@nowhere.invalid',
  ])('is internal for the reserved test domain of %s', (email) => {
    expect(isInternalAddress(email, NO_INTERNAL_ADDRESSES)).toBe(true);
  });
  it('is not internal otherwise', () => {
    expect(isInternalAddress('visitor@mail.dev', admins)).toBe(false);
    expect(isInternalAddress('visitor@example.com.br', admins)).toBe(false);
  });
  it('is internal for an exact excluded address, and only that address', () => {
    const rule = internalAddressRule([], parseExcludedEmails('qa.phone@mail.dev')!);
    expect(isInternalAddress('QA.Phone@mail.dev', rule)).toBe(true);
    expect(isInternalAddress('qa.laptop@mail.dev', rule)).toBe(false);
  });
  it('is internal for any address of an excluded `*@domain`, but not its subdomains', () => {
    const rule = internalAddressRule(['owner@team.dev'], parseExcludedEmails('*@agency.dev')!);
    expect(isInternalAddress('anyone@agency.dev', rule)).toBe(true);
    expect(isInternalAddress('owner@team.dev', rule)).toBe(true);
    expect(isInternalAddress('anyone@mail.agency.dev', rule)).toBe(false);
    expect(isInternalAddress('anyone@agency.dev.br', rule)).toBe(false);
  });
});

describe('parseExcludedEmails', () => {
  it('reads exact addresses and `*@domain`, trimmed and in lower case, skipping empty items', () => {
    expect(parseExcludedEmails(' QA@Mail.dev , ,*@Agency.Dev,')).toEqual({
      addresses: ['qa@mail.dev'],
      domains: ['agency.dev'],
    });
    expect(parseExcludedEmails(undefined)).toEqual(NO_INTERNAL_ADDRESSES);
    expect(parseExcludedEmails('')).toEqual(NO_INTERNAL_ADDRESSES);
  });
  it.each(['agency.dev', '@agency.dev', '*@', '*.agency.dev', 'qa@*.dev', 'a b@mail.dev'])(
    'refuses %s',
    (value) => {
      expect(parseExcludedEmails(value)).toBeNull();
    },
  );
});

describe('INTEREST_LIST', () => {
  it('keeps the retention the ADR states', () => {
    expect(INTEREST_LIST.pendingDays).toBe(7);
    expect(INTEREST_LIST.confirmHours).toBe(48);
    expect(INTEREST_LIST.confirmEmailsPerDay).toBe(3);
  });
});
