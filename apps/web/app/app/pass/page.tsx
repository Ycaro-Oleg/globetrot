import { redirect } from 'next/navigation';
import { loadCurrentTrip } from '../../../lib/current-trip';

/**
 * Where the landing's "Get the pass" leads: a pass belongs to a trip, so this opens the current trip's page at its
 * pass, or the first trip's start for someone who has none (`/app` decides which).
 */
export default async function PassPage() {
  const { trip } = await loadCurrentTrip();
  redirect(trip ? `/app/trips/${trip.id}#pass` : '/app');
}
