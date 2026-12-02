import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { siteOrigin } from '../lib/site-url';
import { getStartingCurrency } from '../lib/starting-currency';
import { Landing } from './landing';
import { SITE_NAME } from './site';

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale, origin] = await Promise.all([
    getTranslations('landing'),
    getLocale(),
    siteOrigin(),
  ]);
  const title = t('metaTitle');
  const description = t('metaDescription');
  return {
    metadataBase: origin,
    title,
    description,
    alternates: { canonical: '/' },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title,
      description,
      url: '/',
      locale: locale.replace('-', '_'),
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/** The landing, with its amounts in the currency this visitor starts in (ADR-0043). */
export default async function HomePage() {
  return <Landing currency={await getStartingCurrency()} />;
}
