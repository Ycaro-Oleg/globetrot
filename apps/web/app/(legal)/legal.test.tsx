import { catalogs, SUPPORTED_LOCALES, type SupportedLocale } from '@globetrot/i18n';
import { createTranslator } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => ({ locale: 'en' as SupportedLocale }));
vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: never) =>
    createTranslator({
      locale: request.locale,
      messages: catalogs[request.locale],
      namespace,
      onError: (error) => {
        throw error;
      },
    }),
}));

import DeleteAccountPage from './delete-account/page';
import { DraftPage } from './draft-page';

const visible = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

describe.each(SUPPORTED_LOCALES)('legal pages in %s', (locale) => {
  const { legal, settings, mobile } = catalogs[locale];
  beforeEach(() => {
    request.locale = locale;
  });

  it('account deletion says how in the app and on the web, what goes, what stays and whom to write to', async () => {
    const html = renderToStaticMarkup(await DeleteAccountPage());
    const seen = visible(html);
    for (const expected of [
      'Globetrot',
      mobile.settings.deleteAccount,
      mobile.settings.deleteConfirm,
      settings.data.deleteStart,
      settings.data.deleteConfirm,
      legal.deletion.subscriptionStore,
      legal.deletion.goneTitle,
      legal.deletion.keptTitle,
      legal.privacy.s1.p,
    ]) {
      expect(seen, expected).toContain(expected);
    }
    // The contact named in the privacy policy, inside the sentence about writing to us.
    const contact = /\S+@\S+\w/.exec(legal.privacy.s1.p)![0];
    expect(seen.split(contact).length).toBe(3);
    expect(html).toContain('href="/settings"');
    expect(html).toContain('href="/privacy"');
  });

  it('the privacy policy leads there, and the terms say who charges in the app', async () => {
    expect(renderToStaticMarkup(await DraftPage({ title: 'privacyTitle' }))).toContain(
      'href="/delete-account"',
    );
    const terms = visible(renderToStaticMarkup(await DraftPage({ title: 'termsTitle' })));
    for (const who of ['Stripe', 'Google Play', 'App Store']) expect(terms).toContain(who);
  });
});
