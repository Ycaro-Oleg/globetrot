'use client';

import { useEffect } from 'react';
import { track } from '../../../lib/analytics';

/** Counts the pass offer once per tab, trip and place (the trip id stays in the tab; it is never sent). */
export function PassOfferSeen({ tripId, after }: { tripId: string; after: string }) {
  useEffect(() => {
    track('pass_offer_seen', `${after}:${tripId}`);
  }, [tripId, after]);
  return null;
}
