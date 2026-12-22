import {
  destinationImage,
  SUGGESTED_DESTINATIONS,
  type DestinationImage,
  type SuggestedDestination,
} from '@globetrot/domain';

interface Point {
  readonly latitude: number;
  readonly longitude: number;
}

/** Close enough to be the same city, whoever placed the pin (about 20 km). */
const SAME_CITY = 0.2;
const near = (a: Point, b: Point) =>
  Math.abs(a.latitude - b.latitude) < SAME_CITY && Math.abs(a.longitude - b.longitude) < SAME_CITY;

/**
 * Our own photo of where a trip goes, for when the photo service has none or does not answer. Only for a trip that
 * starts in one of the catalog's destinations: a photo of somewhere else would be worse than no photo.
 */
export function catalogCover(route: readonly Point[] | undefined): DestinationImage | null {
  const first = route?.[0];
  if (!route || !first) return null;
  const shared = (destination: SuggestedDestination) =>
    destination.stops.filter((stop) => route.some((place) => near(place, stop))).length;
  const best = SUGGESTED_DESTINATIONS.filter((destination) =>
    destination.stops.some((stop) => near(first, stop)),
  ).sort((a, b) => shared(b) - shared(a))[0];
  return best ? destinationImage('destination', best.id) : null;
}
