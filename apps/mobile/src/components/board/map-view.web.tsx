/** The web preview has no native map: the board shows the route list on its own (the non-map path). */
import type { Stop } from '../../lib/route';

export const mapAvailable = false;

export function MapView(_props: {
  stops: readonly Stop[];
  selected: number | null;
  onSelect: (index: number) => void;
  onCenter: (center: { latitude: number; longitude: number }) => void;
  pinMode: boolean;
}) {
  return null;
}
