import { fireEvent, screen } from '@testing-library/react-native';
import Pip from '../app/pip';
import { renderApp } from './render';

const mockPost = jest.fn();
let mockPipOn = true;

jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'en', setLocale: jest.fn() }) }));
jest.mock('../lib/client-config', () => ({
  useClientConfig: () => ({
    features: { pip: mockPipOn, community: false, interestList: false },
    partners: {},
  }),
}));
jest.mock('../lib/queries', () => ({
  useCurrentTrip: () => ({ trip: { id: 't1', title: 'Japan' }, loading: false }),
  useDestinations: () => ({ data: [{ id: 's1', name: 'Kyoto' }] }),
}));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    api: {
      GET: jest.fn(async () => ({ data: { credits: { total: 12 } } })),
      POST: mockPost,
    },
  }),
}));

describe('Pip', () => {
  it('proposes a change list, applies only what is ticked, and says so', async () => {
    mockPipOn = true;
    mockPost
      .mockResolvedValueOnce({
        data: {
          id: 'p1',
          summary: 'Two ideas',
          currency: 'USD',
          status: 'proposed',
          applied: [],
          undoable: false,
          changes: [
            { kind: 'setNights', stopId: 's1', nights: 4 },
            { kind: 'removeStop', stopId: 's1' },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          id: 'p1',
          summary: 'Two ideas',
          currency: 'USD',
          status: 'applied',
          applied: [0],
          undoable: true,
          changes: [
            { kind: 'setNights', stopId: 's1', nights: 4 },
            { kind: 'removeStop', stopId: 's1' },
          ],
        },
      });
    await renderApp(<Pip />, 'en');
    await fireEvent.changeText(
      screen.getByLabelText('What should Pip help with?'),
      'Make it four nights',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ask Pip' }));
    expect(await screen.findByText('Two ideas')).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Remove Kyoto' }));
    await fireEvent.press(screen.getByRole('button', { name: /Apply/ }));
    expect(await screen.findByText('1 change stamped onto your trip.')).toBeTruthy();
    expect(mockPost.mock.calls[1]?.[1]?.body).toEqual({ include: [0] });
  });

  it('stays out of the way while its flag is off', async () => {
    mockPipOn = false;
    await renderApp(<Pip />, 'en');
    expect(screen.queryByRole('button', { name: 'Ask Pip' })).toBeNull();
  });
});
