/** The web preview has no native map: the board shows the route list on its own (the non-map path). */
import type { Ref } from 'react';
import type { Stop } from '../../lib/route';
import type { MapHandle, MapPadding } from './map-handle';

export const mapAvailable = false;

export function MapView(_props: {
  stops: readonly Stop[];
  selected: string | null;
  onSelect: (key: string) => void;
  padding: MapPadding;
  chromeTop: number;
  handle: Ref<MapHandle>;
}) {
  return null;
}
