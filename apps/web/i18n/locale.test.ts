import { describe, expect, it } from 'vitest';
import { catalogs } from '@globetrot/i18n';
import { chooseLocale } from './locale';

/** What a request carries: nothing detectable, a Portuguese browser, an English one, one Globetrot does not speak. */
const NOTHING = { acceptLanguage: null, country: null };
const PT_BROWSER = { acceptLanguage: 'pt-BR,pt;q=0.9,en;q=0.8', country: null };
const EN_BROWSER = { acceptLanguage: 'en-US,en;q=0.9', country: null };
const FR_BROWSER = { acceptLanguage: 'fr-FR,fr;q=0.9', country: null };

describe('chooseLocale: someone who has not chosen a language', () => {
  it('follows the browser', () => {
    expect(chooseLocale(undefined, null, PT_BROWSER)).toBe('pt-BR');
    expect(chooseLocale(undefined, null, { acceptLanguage: 'pt-PT', country: null })).toBe('pt-BR');
    expect(chooseLocale(undefined, null, EN_BROWSER)).toBe('en');
    expect(catalogs.en.webScaffold.headline).not.toBe(catalogs['pt-BR'].webScaffold.headline);
  });

  it('keeps to the browser when the country says otherwise', () => {
    expect(chooseLocale(undefined, null, { ...EN_BROWSER, country: 'BR' })).toBe('en');
    expect(chooseLocale(undefined, null, { ...PT_BROWSER, country: 'US' })).toBe('pt-BR');
  });

  it('uses the country when the browser names no language Globetrot has', () => {
    for (const country of ['BR', 'PT', 'AO', 'MZ', 'CV', 'GW', 'ST', 'TL']) {
      expect(chooseLocale(undefined, null, { ...FR_BROWSER, country })).toBe('pt-BR');
    }
    expect(chooseLocale(undefined, null, { acceptLanguage: null, country: 'BR' })).toBe('pt-BR');
  });

  it('falls back to English when nothing points anywhere', () => {
    expect(chooseLocale(undefined, null, NOTHING)).toBe('en');
    expect(chooseLocale(undefined, null, FR_BROWSER)).toBe('en');
    expect(chooseLocale(undefined, null, { ...FR_BROWSER, country: 'FR' })).toBe('en');
    // Cloudflare's codes for an unknown country and for Tor.
    expect(chooseLocale(undefined, null, { ...FR_BROWSER, country: 'XX' })).toBe('en');
    expect(chooseLocale(undefined, null, { ...FR_BROWSER, country: 'T1' })).toBe('en');
  });

  it('ignores a language cookie it does not support, and detects instead', () => {
    expect(chooseLocale('fr', null, PT_BROWSER)).toBe('pt-BR');
    expect(chooseLocale('pt', null, NOTHING)).toBe('en');
    expect(chooseLocale('', null, { ...FR_BROWSER, country: 'BR' })).toBe('pt-BR');
  });
});

describe('chooseLocale: an explicit choice always wins', () => {
  it('keeps the language cookie (the switch, a ?lang= link) over the browser and the country', () => {
    expect(chooseLocale('en', null, { ...PT_BROWSER, country: 'BR' })).toBe('en');
    expect(chooseLocale('pt-BR', null, { ...EN_BROWSER, country: 'US' })).toBe('pt-BR');
  });

  it('uses a signed-in user’s stored language over the cookie and anything detected', () => {
    expect(chooseLocale('en', { locale: 'pt-BR' }, EN_BROWSER)).toBe('pt-BR');
    expect(chooseLocale('pt-BR', { locale: 'en' }, { ...PT_BROWSER, country: 'BR' })).toBe('en');
    expect(chooseLocale(undefined, { locale: 'en' }, PT_BROWSER)).toBe('en');
    expect(chooseLocale(undefined, { locale: 'pt-BR' }, NOTHING)).toBe('pt-BR');
  });

  it('falls back to the cookie, then detection, when the stored language cannot be used', () => {
    expect(chooseLocale('pt-BR', { locale: 'fr' }, EN_BROWSER)).toBe('pt-BR');
    expect(chooseLocale(undefined, { locale: 'de' }, PT_BROWSER)).toBe('pt-BR');
    expect(chooseLocale('fr', { locale: 'de' }, NOTHING)).toBe('en');
  });
});
