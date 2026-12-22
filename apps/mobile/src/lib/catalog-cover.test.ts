import { suggestedDestination } from '@globetrot/domain';
import { catalogCover } from './catalog-cover';

const route = (id: string) => suggestedDestination(id)!.stops;

describe('a cover from our own photos', () => {
  it('shows the destination the route is in', () => {
    expect(catalogCover(route('japan'))?.id).toBe('destination-japan');
    expect(catalogCover(route('portugal'))?.id).toBe('destination-portugal');
  });

  it('has none for a trip that starts elsewhere, or has no stops yet', () => {
    const oslo = { latitude: 59.9, longitude: 10.7 };
    expect(catalogCover([oslo, ...route('japan')])).toBeNull();
    expect(catalogCover([])).toBeNull();
    expect(catalogCover(undefined)).toBeNull();
  });
});
