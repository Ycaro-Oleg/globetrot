import { fireEvent, screen } from '@testing-library/react-native';
import Budget from '../app/budget';
import Lists from '../app/lists';
import { renderApp } from './render';

const mockPatch = jest.fn(async () => ({ data: { stampsEarned: [] } }));
const money = (amount: string) => ({ amount, currency: 'USD' });

jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/queries', () => ({
  useCurrentTrip: () => ({
    trip: { id: 't1', title: 'Japão', startDate: '2027-06-10' },
    loading: false,
  }),
}));
jest.mock('../lib/session', () => ({
  useSession: () => ({
    api: {
      GET: jest.fn(async (path: string) => {
        if (path.endsWith('/checklist'))
          return {
            data: {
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
              earnedOn: {},
            },
          };
        if (path === '/v1/visas')
          return {
            data: {
              visas: [{ countryCode: 'JP', city: 'Quioto', stampedAt: '2026-01-01T00:00:00Z' }],
            },
          };
        if (path.endsWith('/budget'))
          return {
            data: {
              currency: 'USD',
              total: money('3000.00'),
              guess: null,
              byCategory: [{ category: 'flights', amount: money('1200.00') }],
              byStatus: [{ status: 'estimate', amount: money('3000.00') }],
              savings: {
                status: 'saving',
                saved: money('300.00'),
                monthly: money('300.00'),
                left: money('2700.00'),
              },
            },
          };
        if (path.endsWith('/money') || path.endsWith('/miles')) return { data: null };
        return { data: { expenses: [] } };
      }),
      PATCH: mockPatch,
      PUT: jest.fn(async () => ({ data: {} })),
      POST: jest.fn(),
      DELETE: jest.fn(),
    },
  }),
}));

describe('lists and stamps', () => {
  it('shows checklists as checkboxes, the nine stamps with their state and the passport', async () => {
    await renderApp(<Lists />, 'pt-BR');
    const item = await screen.findByRole('checkbox', { name: 'Passaporte válido' });
    expect(item.props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByLabelText('Destino: Conquistado')).toBeTruthy();
    expect(screen.getByLabelText('Rota: Ainda não')).toBeTruthy();
    expect(screen.getByText(/Japão · Quioto|Japan · Quioto|JP · Quioto/)).toBeTruthy();
    await fireEvent.press(item);
    expect(mockPatch).toHaveBeenCalled();
  });
});

describe('budget', () => {
  it('says what to put aside each month and when you will have it', async () => {
    await renderApp(<Budget />, 'pt-BR');
    expect(await screen.findByText(/Guarde .* por mês e você tem tudo em/)).toBeTruthy();
    expect(screen.getAllByText('Voos').length).toBeGreaterThan(0);
  });
});
