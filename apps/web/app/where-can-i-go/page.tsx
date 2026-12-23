import { readReachQuery, type SearchParams } from '../_reach/query';
import { ReachPage, reachMetadata } from '../_reach/reach-page';

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props) {
  return reachMetadata(readReachQuery(await searchParams, 'en'));
}

/** "Where can I go?" in English (ADR-0028). */
export default async function Page({ searchParams }: Props) {
  return <ReachPage query={readReachQuery(await searchParams, 'en')} />;
}
