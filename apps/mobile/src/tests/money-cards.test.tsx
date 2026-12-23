import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { GroupMoneyCard } from '../components/group-money-card';
import { MilesCard } from '../components/miles-card';
import { renderApp } from './render';

const mockPut = jest.fn(async (..._args: unknown[]) => ({ data: { saved: true } }) as object);

jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/session', () => {
  const brl = (amount: string) => ({ amount, currency: 'BRL' });
  const person = (userId: string, name: string, you: boolean) => ({
    userId,
    name,
    you,
    share: brl('5000.00'),
    saved: brl('1000.00'),
    monthly: brl('400.00'),
    readyMonth: '2027-10',
  });
  const answers: Record<string, unknown> = {
    '/v1/trips/{id}/money': {
      custom: false,
      people: [person('u1', 'Bia', true), person('u2', 'Leo', false)],
      group: { saved: brl('2000.00'), total: brl('10000.00') },
    },
    '/v1/trips/{id}/miles': {
      programs: [
        {
          program: 'smiles',
          balance: 12000,
          onTrip: 5000,
          value: { low: brl('180.00'), high: brl('240.00') },
        },
        {
          program: 'livelo',
          balance: 0,
          onTrip: 0,
          value: { low: brl('0.00'), high: brl('0.00') },
        },
      ],
      researchedOn: '2026-11-20',
      sources: ['Fonte'],
      applied: null,
      withMiles: null,
    },
  };
  const api = {
    GET: async (path: string) => ({ data: answers[path] }),
    PUT: (...args: unknown[]) => mockPut(...args),
  };
  return { useSession: () => ({ api }) };
});

beforeEach(() => mockPut.mockClear());

it('shows each part and saves the person’s own, typed the Brazilian way', async () => {
  await renderApp(<GroupMoneyCard tripId="t1" />, 'pt-BR');
  expect(await screen.findByLabelText(/^Bia \(você\), R\$\s1\.000 de R\$\s5\.000/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Atualizar a minha parte' }));
  await fireEvent.changeText(screen.getByLabelText('Já guardei (BRL)'), '1200,50');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar minha poupança' }));
  expect(mockPut).toHaveBeenCalledWith(
    '/v1/trips/{id}/money/me',
    expect.objectContaining({ body: { saved: '1200.50', monthly: '400.00' } }),
  );
});

it('edits one miles programme at a time and keeps the sheet open when it fails', async () => {
  await renderApp(<MilesCard tripId="t1" />, 'pt-BR');
  await fireEvent.press(await screen.findByRole('button', { name: /^Smiles, 12\.000 milhas/ }));
  await fireEvent.changeText(screen.getByLabelText('Nesta viagem'), '8.000');
  mockPut
    .mockResolvedValueOnce({ data: { saved: true } })
    .mockResolvedValueOnce({ error: { code: 'VALIDATION_FAILED' } });
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar minhas milhas' }));
  expect(await screen.findByText('Não deu certo. Tente de novo em instantes.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar minhas milhas' }));
  await waitFor(() => expect(mockPut).toHaveBeenCalledTimes(4));
  expect(mockPut).toHaveBeenLastCalledWith(
    '/v1/trips/{id}/miles/{program}',
    expect.objectContaining({ body: { miles: 8000 } }),
  );
});
