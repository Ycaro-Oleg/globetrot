import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { siteOrigin } from '../lib/site-url';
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

export default function HomePage() {
  return <Landing />;
}
