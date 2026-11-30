import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

/**
 * A legal text, written from what the product really does. Facts not decided yet are left out rather than shown
 * as placeholders (owner's choice, 2026-11-29); a fuller text and a legal review can come later.
 */
export async function DraftPage({ title }: { title: 'termsTitle' | 'privacyTitle' }) {
  const t = await getTranslations('legal');
  const sections = Object.values(
    t.raw(title === 'termsTitle' ? 'terms' : 'privacy') as Record<string, { h: string; p: string }>,
  );
  return (
    <main style={{ maxWidth: '42rem', margin: '0 auto', padding: '2rem 1.25rem', lineHeight: 1.6 }}>
      <h1>{t(title)}</h1>
      {sections.map((section) => (
        <section key={section.h}>
          <h2 style={{ fontSize: '1.2rem', marginTop: '1.75rem' }}>{section.h}</h2>
          <p>{section.p}</p>
        </section>
      ))}
      <p>
        <Link href="/">{t('back')}</Link>
      </p>
    </main>
  );
}
