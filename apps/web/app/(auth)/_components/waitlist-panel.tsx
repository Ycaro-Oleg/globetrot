import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { InterestListForm } from '../../_interest-list/interest-list-form';
import styles from '../auth.module.css';

/**
 * What `/signup` shows in waitlist mode (ADR-0045): no account can be made yet, so the interest list takes the
 * form's place, and someone who already has an account still finds the way to log in.
 */
export async function WaitlistPanel() {
  const [t, locale] = await Promise.all([getTranslations('auth'), getLocale()]);
  return (
    <div className={styles.view}>
      <h1 className={styles.title}>{t('waitlist.title')}</h1>
      <p className={styles.lead}>{t('waitlist.lead')}</p>
      <InterestListForm
        source="landing"
        locale={locale === 'pt-BR' ? 'pt-BR' : 'en'}
        heading={t('waitlist.formTitle')}
        primary
      />
      <p className={styles.links}>
        <span>{t('signup.haveAccount')}</span>
        <Link href="/login">{t('signup.toLogin')}</Link>
      </p>
    </div>
  );
}
