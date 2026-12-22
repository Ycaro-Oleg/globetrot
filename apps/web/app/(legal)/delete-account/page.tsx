import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { SITE_NAME } from '../../site';
import { LegalPage, LegalSection } from '../draft-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('legal.deletion');
  return { title: `${t('title')} · ${SITE_NAME}`, robots: { index: false } };
}

/**
 * How to delete an account, with no sign-in needed to read it: Google Play asks for this address in the store
 * listing (docs/engineering/store-release.md). Every button is named with its own label from the screens, so the
 * steps cannot drift from them. What goes and what stays follows ADR-0015 and `deleteAccount` in packages/db.
 */
export default async function DeleteAccountPage() {
  const [t, legal, app, tabs, web, nav] = await Promise.all([
    getTranslations('legal.deletion'),
    getTranslations('legal'),
    getTranslations('mobile.settings'),
    getTranslations('mobile.tabs'),
    getTranslations('settings.data'),
    getTranslations('shell.nav'),
  ]);
  // Who runs Globetrot and how to reach them is written once, in the privacy policy's first section.
  const operator = legal('privacy.s1.p');
  const contact = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(operator)?.[0] ?? '';
  return (
    <LegalPage title={t('title')} back={legal('back')}>
      <p>{t('intro')}</p>

      <LegalSection title={t('appTitle')}>
        <ol>
          <li>{t('appStep1', { profile: tabs('profile'), settings: app('title') })}</li>
          <li>{t('appStep2', { data: app('data'), button: app('deleteAccount') })}</li>
          <li>{t('appStep3', { button: app('deleteConfirm') })}</li>
        </ol>
      </LegalSection>

      <LegalSection title={t('webTitle')}>
        <ol>
          <li>
            {t.rich('webStep1', {
              settings: nav('settings'),
              link: (chunks) => <Link href="/settings">{chunks}</Link>,
            })}
          </li>
          <li>{t('webStep2', { data: web('title'), button: web('deleteStart') })}</li>
          <li>{t('webStep3', { button: web('deleteConfirm') })}</li>
        </ol>
      </LegalSection>

      <LegalSection title={t('mailTitle')}>
        <p>{t('mailBody', { contact })}</p>
      </LegalSection>

      <LegalSection title={t('subscriptionTitle')}>
        <ul>
          <li>{t('subscriptionStore')}</li>
          <li>{t('subscriptionWeb')}</li>
        </ul>
      </LegalSection>

      <LegalSection title={t('goneTitle')}>
        <ul>
          {(['gone1', 'gone2', 'gone3', 'gone4', 'gone5'] as const).map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
      </LegalSection>

      <LegalSection title={t('keptTitle')}>
        <ul>
          {(['kept1', 'kept2', 'kept3', 'kept4', 'kept5'] as const).map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
        <p>
          <Link href="/privacy">{t('policy')}</Link>
        </p>
      </LegalSection>

      <LegalSection title={legal('privacy.s1.h')}>
        <p>{operator}</p>
      </LegalSection>
    </LegalPage>
  );
}
