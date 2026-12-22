import type { Metadata } from 'next';
import { Landing } from './landing';
import { landingMetadata } from './landing-metadata';

export function generateMetadata(): Promise<Metadata> {
  return landingMetadata('/');
}

export default function HomePage() {
  return <Landing />;
}
