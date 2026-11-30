import { deviceLocale } from './i18n';

describe('deviceLocale', () => {
  it('takes the first supported phone language, Portuguese variants as pt-BR', () => {
    expect(deviceLocale(['pt-PT', 'en-US'])).toBe('pt-BR');
    expect(deviceLocale(['fr-FR', 'en-GB'])).toBe('en');
    expect(deviceLocale(['ja-JP'])).toBe('en');
    expect(deviceLocale(['pt-BR'])).toBe('pt-BR');
  });
});
