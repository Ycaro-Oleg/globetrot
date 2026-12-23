import { distanceKm } from '@globetrot/domain';
import { Bus, Car, Footprints, Ship, TrainFront, type LucideIcon } from 'lucide-react';
import type { TrailerStop } from './film';

const VEHICLES: Partial<Record<NonNullable<TrailerStop['legMode']>, LucideIcon>> = {
  train: TrainFront,
  bus: Bus,
  car: Car,
  boat: Ship,
  walk: Footprints,
};
/** With no way of travel chosen, a hop shorter than this goes by road and the rest by plane. */
const ROAD_KM = 250;

/** What takes the person from one stop to the next; null is the brand's plane. */
export function vehicleOf(
  from: TrailerStop | undefined,
  to: TrailerStop | undefined,
): LucideIcon | null {
  if (!from || !to) return null;
  if (from.legMode && from.legMode !== 'other') return VEHICLES[from.legMode] ?? null;
  return distanceKm(from, to) < ROAD_KM ? Car : null;
}
