import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import Pip from '../app/pip';
import { renderApp } from './render';

const mockPost = jest.fn();
let mockPipOn = true;
let mockProposals: unknown[] = [];

jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'en', setLocale: jest.fn() }) }));
jest.mock('../lib/client-config', () => ({
  useClientConfig: () => ({
    features: { pip: mockPipOn, community: false, interestList: false },
    partners: {},
  }),
}));
jest.mock('../lib/queries', () => ({
  useCurrentTrip: () => ({ trip: { id: 't1', title: 'Japan', role: 'owner' }, loading: false }),
  useDestinations: () => ({ data: [{ id: 's1', name: 'Kyoto' }] }),
  useBilling: () => ({ data: { credits: { total: 12 } } }),
}));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    api: {
      GET: jest.fn(async () => ({ data: { proposals: mockProposals } })),
      POST: mockPost,
    },
  }),
}));

const proposal = (extra = {}) => ({
  id: 'p1',
  tripId: 't1',
  request: 'Make it four nights',
  summary: 'Two ideas',
  currency: 'USD',
  status: 'proposed',
  applied: [],
  undoable: false,
  createdAt: '2026-12-20T10:00:00.000Z',
  decidedAt: null,
  changes: [
    { kind: 'setNights', stopId: 's1', nights: 4, reason: 'More time for the temples' },
    { kind: 'removeStop', stopId: 's1', reason: '' },
    { kind: 'addPlace', stopId: 's1', name: 'Kinkaku-ji', minutes: 60, day: 2, reason: '' },
    { kind: 'addExpense', category: 'food', description: 'Dinner', amount: '80', reason: '' },
  ],
  ...extra,
});

const askFor = async (text: string) => {
  await fireEvent.changeText(screen.getByLabelText('What should Pip help with?'), text);
  await fireEvent.press(screen.getByRole('button', { name: 'Ask Pip' }));
};

describe('Pip', () => {
  beforeEach(() => {
    mockPipOn = true;
    mockProposals = [];
    mockPost.mockReset();
    jest.mocked(router.push).mockClear();
  });

  it('proposes a change list, applies only what is ticked, and says so', async () => {
    // Like the server: what was answered last is what the list says next.
    const answer = (data: unknown) => async () => {
      mockProposals = [data];
      return { data };
    };
    mockPost
      .mockImplementationOnce(answer(proposal()))
      .mockImplementationOnce(
        answer(proposal({ status: 'applied', applied: [0, 2, 3], undoable: true })),
      );
    await renderApp(<Pip />, 'en');
    await askFor('Make it four nights');
    expect(await screen.findByText('Two ideas')).toBeTruthy();
    expect(screen.getByText('More time for the temples')).toBeTruthy();
    expect(screen.getByText('Day 2 · Kyoto')).toBeTruthy();
    expect(screen.getByText('≈ $80 · estimate')).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Remove Kyoto' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Apply 3 changes' }));
    expect(await screen.findByText('3 changes stamped onto your trip.')).toBeTruthy();
    expect(mockPost.mock.calls[1]?.[1]?.body).toEqual({ include: [0, 2, 3] });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('an idea writes itself in the box and spends nothing until the person asks', async () => {
    await renderApp(<Pip />, 'en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Suggest a packing list' }));
    expect(screen.getByDisplayValue('Suggest a packing list')).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it.each([
    [{ error: { code: 'SOMETHING_NEW' } }, 'That did not work. Try again.'],
    [{ error: { code: 'RATE_LIMITED' } }, /Pip needs a rest/],
  ])('explains a refusal in words, never with a code', async (answer, text) => {
    mockPost.mockResolvedValueOnce(answer);
    await renderApp(<Pip />, 'en');
    await askFor('Help');
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText(/errors\./)).toBeNull();
  });

  it('a timeout reads as Pip not being available, and the button comes back', async () => {
    mockPost.mockRejectedValueOnce(new Error('TimeoutError'));
    await renderApp(<Pip />, 'en');
    await askFor('Help');
    expect(
      await screen.findByText('Pip is not available right now. Try again later.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ask Pip' })).toBeEnabled();
  });

  it('out of credits leads to the plans', async () => {
    mockPost.mockResolvedValueOnce({ error: { code: 'OUT_OF_CREDITS' } });
    await renderApp(<Pip />, 'en');
    await askFor('Help');
    await fireEvent.press(await screen.findByRole('button', { name: 'See plans' }));
    expect(router.push).toHaveBeenCalledWith('/offer');
  });

  it('opens on the answer that still waits, and reports it', async () => {
    mockProposals = [proposal()];
    mockPost.mockResolvedValueOnce({ data: { proposalId: 'p1', reason: 'wrong' } });
    await renderApp(<Pip />, 'en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Report this answer' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'The information is wrong' }));
    await fireEvent.changeText(screen.getByLabelText('More details (optional)'), ' It closed ');
    await fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Report sent. Thank you for telling us.')).toBeTruthy();
    expect(mockPost).toHaveBeenCalledWith('/v1/pip/proposals/{proposalId}/report', {
      params: { path: { proposalId: 'p1' } },
      body: { reason: 'wrong', note: 'It closed' },
    });
  });

  it('says so in the sheet when a report could not be sent', async () => {
    mockProposals = [proposal()];
    mockPost.mockRejectedValueOnce(new TypeError('Network request failed'));
    await renderApp(<Pip />, 'pt-BR');
    await fireEvent.press(await screen.findByRole('button', { name: 'Denunciar esta resposta' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Outro motivo' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar denúncia' }));
    expect(await screen.findByText(/Sem conexão/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar denúncia' })).toBeEnabled();
  });

  it('opens an earlier answer from the history', async () => {
    mockProposals = [proposal({ status: 'discarded' })];
    await renderApp(<Pip />, 'en');
    await fireEvent.press(screen.getByRole('button', { name: 'Earlier answers' }));
    await fireEvent.press(await screen.findByText('Make it four nights'));
    await waitFor(() => expect(screen.getByText('Two ideas')).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Apply/ })).toBeNull();
  });

  it('stays out of the way while its flag is off', async () => {
    mockPipOn = false;
    await renderApp(<Pip />, 'en');
    expect(screen.queryByRole('button', { name: 'Ask Pip' })).toBeNull();
  });
});
