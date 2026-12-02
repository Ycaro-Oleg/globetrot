import { itineraryImage } from '../../_itinerary/image';
import { costRoute } from '../../_route-cost/routes';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Globetrot';

export default async function Image({ params }: { params: Promise<{ rota: string }> }) {
  return itineraryImage(costRoute((await params).rota)?.to ?? null, 'pt');
}
