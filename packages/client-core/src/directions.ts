/** A search link the phone opens in its maps app, for the place in its city. */
export function directionsUrl(place: string, stop: string | null | undefined): string {
  const query = stop ? `${place}, ${stop}` : place;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
