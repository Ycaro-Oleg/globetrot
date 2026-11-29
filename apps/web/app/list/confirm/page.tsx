import { catalogs } from '@globetrot/i18n';
import type { Metadata } from 'next';
import Link from 'next/link';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { LEAD_TOKEN_PATTERN, listLocale } from '../../../lib/leads';
import { ConfirmListButton } from '../../_interest-list/confirm-list-button';
import styles from '../../_interest-list/interest-list.module.css';
import { SITE_NAME } from '../../site';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ token?: string | string[]; lang?: string | string[] }> };

async function pageLocale(searchParams: Props['searchParams']) {
  return (
    listLocale((await searchParams).lang) ?? ((await getLocale()) === 'pt-BR' ? 'pt-BR' : 'en')
  );
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getTranslations({
    locale: await pageLocale(searchParams),
    namespace: 'interestList.confirm',
  });
  return { title: `${t('pageTitle')} · ${SITE_NAME}`, robots: { index: false, follow: false } };
}

/**
 * The confirmation link of a list email (#191's contract), in the email's language (`lang`). Opening it changes
 * nothing: the person confirms with the button, and then sees confirmed, already confirmed, expired or not found,
 * each with the way back to the landing. A link without a well-formed token says "not found" at once.
 */
export default async function ConfirmListPage({ searchParams }: Props) {
  const locale = await pageLocale(searchParams);
  const raw = (await searchParams).token;
  const token = typeof raw === 'string' && LEAD_TOKEN_PATTERN.test(raw) ? raw : null;
  const t = await getTranslations({ locale, namespace: 'interestList.confirm' });
  return (
    <main className={styles.page} lang={locale}>
      {token ? (
        <NextIntlClientProvider
          locale={locale}
          messages={{ interestList: catalogs[locale].interestList }}
        >
          <ConfirmListButton token={token} />
        </NextIntlClientProvider>
      ) : (
        <>
          <h1>{t('not_found.title')}</h1>
          <p>{t('not_found.body')}</p>
          <p>
            <Link href="/">{t('back')}</Link>
          </p>
        </>
      )}
    </main>
  );
}
