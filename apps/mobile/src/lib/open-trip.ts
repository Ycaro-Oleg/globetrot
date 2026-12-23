import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CURRENT_TRIP_KEY } from './funnel';
import { writeJson } from './storage';

/** Makes a trip the person just joined, copied or left the one the app opens on (`null`: the most recent one). */
export function useOpenTrip() {
  const queryClient = useQueryClient();
  return async (tripId: string | null) => {
    await writeJson(CURRENT_TRIP_KEY, tripId);
    queryClient.setQueryData(['current-trip-id'], tripId);
    // The list first, or the home would show the previous trip for a moment.
    await queryClient.invalidateQueries({ queryKey: ['trips'], refetchType: 'all' });
    void queryClient.invalidateQueries();
    router.dismissTo('/(tabs)');
  };
}

/** Back from a screen a link opened: there may be nothing behind it, and `/` knows where each person starts. */
export const leaveLink = () => (router.canGoBack() ? router.back() : router.replace('/'));
