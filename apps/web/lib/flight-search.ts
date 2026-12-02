/**
 * A Google Flights search for the trip, to check the real price against the typical range (ADR-0043). A plain link:
 * no partner, no commission, and nothing is sent until the person opens it.
 */
export function flightSearchUrl(input: {
  readonly from: string;
  readonly to: string;
  readonly start: string;
  readonly end: string;
  readonly currency: string;
  readonly locale: string;
}): string {
  const url = new URL('https://www.google.com/travel/flights');
  url.searchParams.set(
    'q',
    `Flights from ${input.from} to ${input.to} on ${input.start} through ${input.end}`,
  );
  url.searchParams.set('curr', input.currency);
  url.searchParams.set('hl', input.locale);
  return url.toString();
}
