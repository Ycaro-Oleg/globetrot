import { fireEvent, screen } from '@testing-library/react-native';
import Days from '../app/days';
import { renderApp } from './render';

const mockPatch = jest.fn(async () => ({ data: {} }));

jest.mock('../lib/queries', () => ({
  useCurrentTrip: () => ({
    trip: { id: 't1', title: 'Portugal', startDate: '2027-06-10' },
    loading: false,
  }),
  useDestinations: () => ({ data: [{ id: 's1', name: 'Lisboa', nights: 2 }], isLoading: false }),
}));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    api: {
      GET: jest.fn(async () => ({
        data: {
          places: [
            { id: 'p1', destinationId: 's1', name: 'Torre de Belém', minutes: 90, day: null },
          ],
        },
      })),
      PATCH: mockPatch,
      POST: jest.fn(),
      DELETE: jest.fn(),
    },
  }),
}));
jest.mock('expo-file-system', () => ({ File: class {}, Paths: { cache: '' } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));

describe('itinerary', () => {
  it('lists a day per night with its stop, keeps unplanned places in "No day" and moves one by buttons', async () => {
    await renderApp(<Days />, 'en');
    expect(await screen.findByText(/Day 1 · 2027-06-10/)).toBeTruthy();
    expect(screen.getByText('Torre de Belém')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Move to' }));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Day 2' })[0]!);
    expect(mockPatch).toHaveBeenCalledWith(
      '/v1/trips/{id}/day-places/{placeId}',
      expect.objectContaining({ body: { day: 2 } }),
    );
  });
});
