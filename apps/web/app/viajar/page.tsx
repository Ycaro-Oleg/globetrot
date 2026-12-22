import type { Metadata } from 'next';
import { Landing } from '../landing';
import { landingMetadata } from '../landing-metadata';

/**
 * The landing at a short address, for replies on X: `globetrot.com.br/viajar` instead of a line of `utm_*` tags
 * (`lib/short-links.ts` says what a visit here counts as). It names itself, not `/`, as its address, because social
 * networks keep one card per address. Search engines are asked to leave it out, so it does not compete with `/`.
 */
export async function generateMetadata(): Promise<Metadata> {
  return { ...(await landingMetadata('/viajar')), robots: { index: false, follow: true } };
}

export default function ShortLinkPage() {
  return <Landing />;
}
