import { describe, expect, it } from 'vitest';
import {
  COUNTRY_HEADER,
  DEFAULT_LOCALE,
  detectLocale,
  isSupportedLocale,
  LOCALE_COOKIE,
  localeForCountry,
  localeFromCookieHeader,
  matchLocale,
  negotiateLocale,
  parseAcceptLanguage,
  startingCurrency,
  SUPPORTED_LOCALES,
} from './locales';

describe('supported locales', () => {
  it('ships English (source) and Brazilian Portuguese', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en', 'pt-BR']);
    expect(DEFAULT_LOCALE).toBe('en');
  });

  it('recognises supported tags exactly', () => {
    expect(isSupportedLocale('pt-BR')).toBe(true);
    expect(isSupportedLocale('pt')).toBe(false);
    expect(isSupportedLocale(42)).toBe(false);
  });
});

describe('negotiateLocale', () => {
  it.each<[string[], string]>([
    [['pt-BR'], 'pt-BR'],
    [['pt-PT'], 'pt-BR'],
    [['pt'], 'pt-BR'],
    [['en-GB'], 'en'],
    [['EN-us'], 'en'],
    [['fr-FR', 'pt'], 'pt-BR'],
    [['fr', 'de'], 'en'],
    [['not a tag!!', 'pt-BR'], 'pt-BR'],
    [[], 'en'],
  ])('%j → %s', (preferred, expected) => {
    expect(negotiateLocale(preferred)).toBe(expected);
  });

  it('is matchLocale with the default for no match, which matchLocale reports as null', () => {
    expect(matchLocale(['fr', 'de'])).toBeNull();
    expect(matchLocale([])).toBeNull();
    expect(matchLocale(['fr', 'en-US'])).toBe('en');
    expect(matchLocale(['pt-AO'])).toBe('pt-BR');
  });
});

describe('parseAcceptLanguage', () => {
  it('orders tags by quality, keeping header order for ties', () => {
    expect(parseAcceptLanguage('en;q=0.8, pt-BR, pt;q=0.9, es;q=0.8')).toEqual([
      'pt-BR',
      'pt',
      'en',
      'es',
    ]);
  });

  it('drops wildcards, q=0 and malformed qualities', () => {
    expect(parseAcceptLanguage('*, fr;q=0, de;q=abc, it')).toEqual(['it']);
  });

  it('handles missing headers', () => {
    expect(parseAcceptLanguage(undefined)).toEqual([]);
    expect(parseAcceptLanguage('')).toEqual([]);
  });

  it('feeds negotiation', () => {
    expect(negotiateLocale(parseAcceptLanguage('fr-CA,fr;q=0.9,pt;q=0.5'))).toBe('pt-BR');
  });

  it('reads only the first entries of an overlong header', () => {
    const junk = Array.from({ length: 5000 }, () => 'xx').join(',');
    expect(parseAcceptLanguage(`${junk},pt-BR`)).not.toContain('pt-BR');
    expect(parseAcceptLanguage(`${junk},pt-BR`).length).toBeLessThanOrEqual(32);
  });
});

describe('localeForCountry', () => {
  it.each(['BR', 'PT', 'AO', 'MZ', 'CV', 'GW', 'ST', 'TL', 'br', ' pt '])(
    '%j speaks Portuguese',
    (country) => {
      expect(localeForCountry(country)).toBe('pt-BR');
    },
  );

  it.each([undefined, null, '', 'US', 'AR', 'ES', 'XX', 'T1', 'BRA', 'B R', '<script>'])(
    'gives nothing for %j',
    (country) => {
      expect(localeForCountry(country)).toBeNull();
    },
  );
});

describe('startingCurrency', () => {
  it('is reais in Brazilian Portuguese or from Brazil, US dollars otherwise', () => {
    expect(startingCurrency({ locale: 'pt-BR' })).toBe('BRL');
    expect(startingCurrency({ locale: 'pt-BR', country: 'PT' })).toBe('BRL');
    expect(startingCurrency({ locale: 'en', country: 'br' })).toBe('BRL');
    expect(startingCurrency({ locale: 'en', country: 'US' })).toBe('USD');
    expect(startingCurrency({ locale: 'en', country: null })).toBe('USD');
    expect(startingCurrency({ locale: 'en' })).toBe('USD');
  });
});

describe('detectLocale', () => {
  it('follows the browser first, even against the country', () => {
    expect(detectLocale({ acceptLanguage: 'pt-BR,pt;q=0.9,en;q=0.8' })).toBe('pt-BR');
    expect(detectLocale({ acceptLanguage: 'pt-PT' })).toBe('pt-BR');
    expect(detectLocale({ acceptLanguage: 'en-US,en;q=0.9', country: 'BR' })).toBe('en');
    expect(detectLocale({ acceptLanguage: 'pt-BR', country: 'US' })).toBe('pt-BR');
    // A supported language anywhere in the list beats the country.
    expect(detectLocale({ acceptLanguage: 'fr-FR,fr;q=0.9,en;q=0.5', country: 'BR' })).toBe('en');
  });

  it('uses the country when the browser names no supported language', () => {
    expect(detectLocale({ acceptLanguage: 'es-AR,es;q=0.9', country: 'BR' })).toBe('pt-BR');
    expect(detectLocale({ acceptLanguage: 'fr', country: 'ao' })).toBe('pt-BR');
    expect(detectLocale({ acceptLanguage: null, country: 'PT' })).toBe('pt-BR');
    expect(detectLocale({ acceptLanguage: '*', country: 'MZ' })).toBe('pt-BR');
  });

  it('falls back to English otherwise', () => {
    expect(detectLocale({})).toBe('en');
    expect(detectLocale({ acceptLanguage: 'de-DE', country: 'DE' })).toBe('en');
    expect(detectLocale({ acceptLanguage: 'es', country: 'XX' })).toBe('en');
    expect(detectLocale({ acceptLanguage: '', country: '' })).toBe('en');
  });

  it('reads the country from Cloudflare’s header, whatever its case', () => {
    const headers = new Headers({ 'Accept-Language': 'es', 'CF-IPCountry': 'BR' });
    expect(COUNTRY_HEADER).toBe('cf-ipcountry');
    expect(
      detectLocale({
        acceptLanguage: headers.get('accept-language'),
        country: headers.get(COUNTRY_HEADER),
      }),
    ).toBe('pt-BR');
  });
});

describe('localeFromCookieHeader', () => {
  it('reads the language cookie among others', () => {
    expect(localeFromCookieHeader(`a=1; ${LOCALE_COOKIE}=pt-BR; b=2`)).toBe('pt-BR');
    expect(localeFromCookieHeader(`${LOCALE_COOKIE}=en`)).toBe('en');
  });

  it.each([
    undefined,
    null,
    '',
    'a=1; b=2',
    `${LOCALE_COOKIE}=fr`,
    `${LOCALE_COOKIE}=pt-br`,
    `${LOCALE_COOKIE}=`,
    `x${LOCALE_COOKIE}=en`,
    `${LOCALE_COOKIE}x=en`,
    LOCALE_COOKIE,
  ])('finds nothing usable in %j', (header) => {
    expect(localeFromCookieHeader(header)).toBeNull();
  });
});
