import Link from 'next/link';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

/** The frame every legal page shares. */
export function LegalPage({
  title,
  back,
  children,
}: {
  title: string;
  back: string;
  children: ReactNode;
}) {
  return (
    <main style={{ maxWidth: '42rem', margin: '0 auto', padding: '2rem 1.25rem', lineHeight: 1.6 }}>
      <h1>{title}</h1>
      {children}
      <p>
        <Link href="/">{back}</Link>
      </p>
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 style={{ fontSize: '1.2rem', marginTop: '1.75rem' }}>{title}</h2>
      {children}
    </section>
  );
}

/**
 * A legal text, written from what the product really does. Facts not decided yet are left out rather than shown
 * as placeholders (owner's choice, 2026-11-29); a fuller text and a legal review can come later.
 */
export async function DraftPage({ title }: { title: 'termsTitle' | 'privacyTitle' }) {
  const t = await getTranslations('legal');
  const sections = Object.entries(
    t.raw(title === 'termsTitle' ? 'terms' : 'privacy') as Record<string, { h: string; p: string }>,
  );
  return (
    <LegalPage title={t(title)} back={t('back')}>
      {sections.map(([key, section]) => (
        <LegalSection key={key} title={section.h}>
          <p>{section.p}</p>
          {title === 'privacyTitle' && key === 's11' ? (
            <p>
              <Link href="/delete-account">{t('deletion.link')}</Link>
            </p>
          ) : null}
        </LegalSection>
      ))}
    </LegalPage>
  );
}
