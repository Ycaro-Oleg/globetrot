'use client';

import { useEffect } from 'react';
import { track } from '../../../lib/analytics';

/**
 * Counts a confirmed email (`lead_captured`, #192) once. The page renders it only for a real confirmation: not
 * for "already confirmed", and not for a team or test entry. `track` also skips the team's own devices.
 */
export function LeadCaptured() {
  useEffect(() => {
    track('lead_captured', 'confirm');
  }, []);
  return null;
}
