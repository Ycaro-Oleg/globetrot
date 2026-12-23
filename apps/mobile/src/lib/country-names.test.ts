import { listCountryCodes } from '@globetrot/domain';
import { countryName } from './country-names';

it('names every country in both languages, without Intl.DisplayNames', () => {
  expect(countryName('JP', 'pt-BR')).toBe('Japão');
  expect(countryName('jp', 'en')).toBe('Japan');
  expect(countryName('XX', 'en')).toBe('XX');
  for (const code of listCountryCodes()) {
    expect(countryName(code, 'en')).not.toBe(code);
    expect(countryName(code, 'pt-BR')).not.toBe(code);
  }
});
