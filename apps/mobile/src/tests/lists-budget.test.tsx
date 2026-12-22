import type { SupportedLocale } from '@globetrot/i18n';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import Budget from '../app/budget';
import Lists from '../app/lists';
import { SnackbarProvider } from '../components/snackbar';
import { renderApp } from './render';

const money = (amount: string, currency = 'USD') => ({ amount, currency });
const mockBudget = (over: { total?: string; monthly?: string; currency?: string } = {}) => {
  const currency = over.currency ?? 'USD';
  const m = (amount: string) => ({
    amount: currency === 'JPY' ? amount.replace(/\..*/, '') : amount,
    currency,
  });
  return {
    currency,
    total: m(over.total ?? '3000.00'),
    guess: null,
    byCategory: [{ category: 'flights', amount: m('1200.00') }],
    byStatus: [{ status: 'estimate', amount: m('3000.00') }],
    savings: {
      status: 'saving',
      saved: m('300.00'),
      monthly: m(over.monthly ?? '300.00'),
      left: m('2700.00'),
      departure: null,
      readyMonth: null,
      monthlyNeeded: null,
      onTime: null,
      progressBasisPoints: 1000,
    },
  };
};
const mockCost = {
  id: 'e1',
  description: 'Passagem',
  category: 'flights',
  status: 'estimate',
  original: money('1200.00'),
  inTripCurrency: money('1200.00'),
  fx: null,
  guess: false,
  paidBy: null,
  destinationId: null,
};
const mockLists = {
  items: [{ id: 'i1', group: 'documents', label: 'Passaporte válido', done: false }],
  readiness: {
    dest: true,
    route: false,
    budget: false,
    saved: false,
    docs: false,
    stays: false,
    itin: false,
    check: false,
    ready: false,
  },
  earnedOn: { dest: '2026-11-03' },
  firstTime: [] as string[],
};

let mockLocale: SupportedLocale = 'pt-BR';
let mockRole = 'owner';
let mockStart: string | null = '2099-06-10';
let mockData = mockBudget();
let mockItems = mockLists;

type Call = { params?: { path: Record<string, string> }; body?: Record<string, unknown> };
type Reply = Promise<{ data?: unknown; error?: unknown }>;
const mockApi = {
  GET: jest.fn(async (path: string) => {
    if (path.endsWith('/checklist')) return { data: mockItems };
    if (path === '/v1/visas')
      return {
        data: {
          visas: [{ countryCode: 'JP', city: 'Quioto', stampedAt: '2026-01-01T12:00:00Z' }],
        },
      };
    if (path.endsWith('/budget')) return { data: mockData };
    if (path.endsWith('/expenses')) return { data: { expenses: [mockCost] } };
    if (path.endsWith('/savings/history'))
      return {
        data: {
          currency: 'USD',
          saved: money('300.00'),
          start: money('0.00'),
          weeks: [{ week: '2026-W40', amount: money('300.00'), saved: money('300.00') }],
        },
      };
    return { error: { code: 'NOT_FOUND' } };
  }),
  PATCH: jest.fn(async (_path: string, _call: Call): Reply => ({ data: mockItems })),
  PUT: jest.fn(async (path: string, _call: Call): Reply =>
    path.endsWith('/savings') ? { data: mockData } : { data: mockCost },
  ),
  POST: jest.fn(async (_path: string, _call: Call): Reply => ({ data: mockItems })),
  DELETE: jest.fn(async (_path: string, _call: Call): Reply => ({ data: mockItems })),
};

jest.mock('../lib/i18n', () => ({
  useLocale: () => ({ locale: mockLocale, setLocale: jest.fn() }),
}));
jest.mock('../lib/queries', () => ({
  useCurrentTrip: () => ({
    trip: { id: 't1', title: 'Japão', startDate: mockStart, role: mockRole },
    loading: false,
  }),
  useDestinations: () => ({ data: [{ id: 's1', name: 'Quioto', countryCode: 'JP' }] }),
}));
jest.mock('../lib/session', () => ({ useSession: () => ({ api: mockApi }) }));

const show = (screenUi: React.ReactElement) =>
  renderApp(<SnackbarProvider>{screenUi}</SnackbarProvider>, mockLocale);

beforeEach(() => {
  jest.clearAllMocks();
  mockLocale = 'pt-BR';
  mockRole = 'owner';
  mockStart = '2099-06-10';
  mockData = mockBudget();
  mockItems = mockLists;
});

describe('lists and passport', () => {
  it('ticks at once, and puts it back with a message when it could not be saved', async () => {
    let answer: (value: { error: unknown }) => void = () => {};
    mockApi.PATCH.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await show(<Lists />);
    const item = () => screen.getByRole('checkbox', { name: 'Passaporte válido' });
    await screen.findByRole('checkbox', { name: 'Passaporte válido' });
    await fireEvent.press(item());
    await waitFor(() => expect(item().props.accessibilityState).toMatchObject({ checked: true }));
    answer({ error: { code: 'UNKNOWN' } });
    expect(await screen.findByText('Algo deu errado. Tente de novo.')).toBeTruthy();
    expect(item().props.accessibilityState).toMatchObject({ checked: false });
  });

  it('adds one item after another and shows it before the server answers', async () => {
    mockApi.POST.mockReturnValueOnce(new Promise(() => {}));
    await show(<Lists />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Adicionar um item: Documentos' }),
    );
    const field = screen.getByLabelText('Adicionar um item');
    await fireEvent.changeText(field, 'Carteira de vacinação');
    await fireEvent(field, 'submitEditing');
    expect(await screen.findByText('Carteira de vacinação')).toBeTruthy();
    expect(field.props.submitBehavior).toBe('submit');
    expect(screen.getByLabelText('Adicionar um item').props.value).toBe('');
    expect(mockApi.POST.mock.calls[0]![1].body).toEqual({
      items: [{ group: 'documents', label: 'Carteira de vacinação' }],
    });
  });

  it('removes with Undo, and offers the usual items still missing', async () => {
    mockApi.DELETE.mockResolvedValueOnce({ data: { ...mockLists, items: [] } });
    await show(<Lists />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remover Passaporte válido' }));
    expect(await screen.findByText('Passaporte válido removido')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Adicionar itens sugeridos' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() =>
      expect(mockApi.POST.mock.calls[0]![1].body).toEqual({
        items: [{ group: 'documents', label: 'Passaporte válido' }],
      }),
    );
  });

  it('says a stamp was earned the first time it is', async () => {
    mockApi.PATCH.mockResolvedValueOnce({ data: { ...mockLists, firstTime: ['docs'] } });
    await show(<Lists />);
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Passaporte válido' }));
    expect(await screen.findByText('Novo carimbo: Documentos')).toBeTruthy();
  });

  it.each([
    ['pt-BR', 'Passaporte', 'Destino: Conquistado, 3 de nov. de 2026', 'Rota: Ainda não', 'Japão'],
    ['en', 'Passport', 'Destination: Earned, Nov 3, 2026', 'Route: Not yet', 'Japan'],
  ] as const)(
    'keeps the stamps and the visas in words (%s)',
    async (locale, tab, got, not, land) => {
      mockLocale = locale;
      await show(<Lists />);
      await fireEvent.press(await screen.findByRole('radio', { name: tab }));
      expect(screen.getByLabelText(got)).toBeTruthy();
      expect(screen.getByLabelText(not)).toBeTruthy();
      expect(await screen.findByText(land)).toBeTruthy();
    },
  );

  it('lets someone who can only see the trip read the lists, not change them', async () => {
    mockRole = 'viewer';
    await show(<Lists />);
    const item = await screen.findByRole('checkbox', { name: 'Passaporte válido' });
    expect(item.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.queryByRole('button', { name: /Adicionar|Remover|sugest/ })).toBeNull();
  });
});

describe('budget', () => {
  it('answers how much and whether it is on track, first', async () => {
    await show(<Budget />);
    expect(
      await screen.findByText(/^Sim: até .* de \d{4}, guardando US\$\s?300 por mês\.$/),
    ).toBeTruthy();
    expect(screen.getByText(/^US\$\s?3\.000$/)).toBeTruthy();
    expect(screen.getByLabelText(/^10% · US\$\s?300 de US\$\s?3\.000$/)).toBeTruthy();
  });

  it('says it is late and what it would take', async () => {
    mockStart = new Date(Date.now() + 70 * 86_400_000).toISOString().slice(0, 10);
    await show(<Budget />);
    expect(await screen.findByText(/^Ainda não: nesse ritmo, só em .* Guarde US\$/)).toBeTruthy();
  });

  it('writes the monthly amount once, after the last tap, without the saved amount', async () => {
    await show(<Budget />);
    const more = await screen.findByRole('button', { name: 'Mais por mês' });
    await fireEvent.press(more);
    await fireEvent.press(more);
    expect(screen.getByRole('button', { name: /^Por mês: US\$\s?350$/ })).toBeTruthy();
    expect(mockApi.PUT).not.toHaveBeenCalled();
    await waitFor(() => expect(mockApi.PUT).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(mockApi.PUT.mock.calls[0]).toEqual([
      '/v1/trips/{id}/savings',
      { params: { path: { id: 't1' } }, body: { monthly: '350.00' } },
    ]);
  });

  it('steps by an amount that makes sense in the trip’s currency', async () => {
    mockData = mockBudget({ currency: 'JPY', total: '300000', monthly: '20000' });
    mockApi.GET.mockImplementation((async (path: string) =>
      path.endsWith('/budget')
        ? { data: mockData }
        : path.endsWith('/expenses')
          ? { data: { expenses: [] } }
          : { error: {} }) as never);
    await show(<Budget />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Mais por mês' }));
    expect(screen.getByRole('button', { name: /^Por mês: JP¥\s?22\.500$/ })).toBeTruthy();
  });
});

describe('costs', () => {
  const listed = async (path: string) => {
    if (path.endsWith('/budget')) return { data: mockData };
    if (path.endsWith('/expenses')) return { data: { expenses: [mockCost] } };
    return { error: { code: 'NOT_FOUND' } };
  };
  beforeEach(() => void mockApi.GET.mockImplementation(listed as never));

  it('adds a cost from the one sheet, typed the Brazilian way', async () => {
    await show(<Budget />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar um custo' }));
    const save = () => fireEvent.press(screen.getByRole('button', { name: 'Adicionar' }));
    await save();
    expect(screen.getByText('Diga o que é.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('O que é'), 'Hotel em Quioto');
    await save();
    expect(screen.getByText(/^Digite um valor maior que zero/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Valor (USD)'), '1.500,50');
    await fireEvent.press(screen.getByRole('radio', { name: 'JPY' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'USD' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Pago' }));
    await save();
    await waitFor(() => expect(mockApi.POST).toHaveBeenCalled());
    expect(mockApi.POST.mock.calls[0]![1].body).toEqual({
      description: 'Hotel em Quioto',
      category: 'other',
      status: 'paid',
      amount: '1500.50',
      currency: 'USD',
      paidBy: null,
      destinationId: null,
    });
    expect(await screen.findByText('Custo adicionado')).toBeTruthy();
  });

  it('asks for the rate only for another currency, and names the real reason it failed', async () => {
    await show(<Budget />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar um custo' }));
    await fireEvent.changeText(screen.getByLabelText('O que é'), 'Jantar');
    await fireEvent.press(screen.getByRole('radio', { name: 'JPY' }));
    await fireEvent.changeText(screen.getByLabelText('Valor (JPY)'), '8000');
    const save = () => fireEvent.press(screen.getByRole('button', { name: 'Adicionar' }));
    await save();
    expect(screen.getByText(/^Informe a taxa para USD/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Quanto vale 1 JPY em USD?'), '0,0063');
    mockApi.POST.mockRejectedValueOnce(new TypeError('Network request failed'));
    await save();
    expect(await screen.findByText(/^Sem conexão\. Confira/)).toBeTruthy();
    mockApi.POST.mockResolvedValueOnce({ error: { code: 'VALIDATION_FAILED' } });
    await save();
    expect(await screen.findByText(/^Não foi possível salvar o custo/)).toBeTruthy();
    expect(mockApi.POST.mock.calls.at(-1)![1].body).toMatchObject({ fxRate: '0.0063' });
    // The same cost under the same key: if the first answer was lost, the second try does not add it twice.
    const keys = mockApi.POST.mock.calls
      .slice(-2)
      .map(
        (call) => (call[1] as { headers?: Record<string, string> }).headers?.['Idempotency-Key'],
      );
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it('changes a cost in the same sheet', async () => {
    await show(<Budget />);
    await fireEvent.press(await screen.findByRole('button', { name: /^Passagem,/ }));
    expect(screen.getByLabelText('Valor (USD)').props.value).toBe('1200');
    await fireEvent.press(screen.getByRole('radio', { name: 'Confirmado' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mockApi.PUT).toHaveBeenCalled());
    expect(mockApi.PUT.mock.calls[0]).toEqual([
      '/v1/trips/{id}/expenses/{expenseId}',
      {
        params: { path: { id: 't1', expenseId: 'e1' } },
        body: expect.objectContaining({ amount: '1200.00', status: 'confirmed' }),
      },
    ]);
  });

  it('removes a cost and puts it back with Undo', async () => {
    await show(<Budget />);
    await fireEvent.press(await screen.findByRole('button', { name: /^Passagem,/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remover este custo' }));
    expect(await screen.findByText('Removido: Passagem')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => expect(mockApi.POST).toHaveBeenCalled());
    expect(mockApi.POST.mock.calls[0]![1].body).toMatchObject({
      description: 'Passagem',
      amount: '1200.00',
      category: 'flights',
      status: 'estimate',
    });
  });

  it('draws where the money goes and what is settled, each with words', async () => {
    await show(<Budget />);
    expect(
      await screen.findByLabelText(/Quanto já está garantido\. Estimativa: US\$\s?3\.000/),
    ).toBeTruthy();
    expect(screen.getByLabelText(/Voos: US\$\s?1\.200, 40\s?%/)).toBeTruthy();
  });

  it('shows someone who can only see the trip no way to change it', async () => {
    mockRole = 'viewer';
    await show(<Budget />);
    expect(await screen.findByText('Passagem')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /custo|por mês|Passagem|guardado/i })).toBeNull();
  });
});
