import type { Stop } from '../../lib/route';

/** What covers the map on each side, in points. */
export interface MapPadding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** How the board moves the map and asks it questions. */
export interface MapHandle {
  /** Shows the whole route. */
  fit: (stops: readonly Stop[], padding: MapPadding) => void;
  /** Eases to one stop, without zooming out. */
  focus: (stop: Stop, padding: MapPadding) => void;
  /** The place under a point of the screen, whatever the padding; null while there is no map. */
  coordinateAt: (x: number, y: number) => Promise<{ latitude: number; longitude: number } | null>;
}
