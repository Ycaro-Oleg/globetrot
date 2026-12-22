import { fireEvent, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { DepartureCard } from '../components/departure-card';
import { StartDateField } from '../components/start-date-field';
import { renderApp } from './render';

const mockPlan = {
  startDate: '2027-04-03',
  steps: [
    { key: 'passport', dueOn: '2026-12-01', done: false, due: true },
    { key: 'flights', dueOn: '2027-01-15', done: false, due: false },
  ],
  total: 13,
  locked: 11,
};
const mockGet = jest.fn(async () => ({ data: mockPlan }));
const mockPut = jest.fn(async () => ({
  data: { ...mockPlan, steps: [{ ...mockPlan.steps[0], done: true }, mockPlan.steps[1]] },
}));
const mockPatch = jest.fn(async () => ({ data: {} }));

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/session', () => ({
  useSession: () => ({ api: { GET: mockGet, PUT: mockPut, PATCH: mockPatch } }),
}));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: {
    open: ({ onChange }: { onChange: (e: { type: string }, d: Date) => void }) =>
      onChange({ type: 'set' }, new Date(2027, 4, 20)),
  },
}));

describe('until departure', () => {
  it('lists the dated steps, marks the one that is due and ticks a step', async () => {
    await renderApp(<DepartureCard tripId="t1" />, 'pt-BR');
    const passport = await screen.findByRole('checkbox', { name: /Conferir o passaporte, Agora/ });
    expect(screen.getByText('0 de 13 passos feitos')).toBeTruthy();
    await fireEvent.press(passport);
    expect(mockPut).toHaveBeenCalledWith('/v1/trips/{id}/departure/{step}', {
      params: { path: { id: 't1', step: 'passport' } },
      body: { done: true },
    });
    expect(await screen.findByText('1 de 13 passos feitos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver o passe' })).toBeTruthy();
  });

  it('takes the tick back when it could not be saved', async () => {
    mockPut.mockRejectedValueOnce(new TypeError('Network request failed'));
    await renderApp(<DepartureCard tripId="t1" />, 'pt-BR');
    const passport = await screen.findByRole('checkbox', { name: /Conferir o passaporte/ });
    await fireEvent.press(passport);
    expect(await screen.findByText('0 de 13 passos feitos')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /Conferir o passaporte, Agora/ })).toBeTruthy();
  });
});

describe('start date', () => {
  it('saves the day picked in the Android date dialog', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderApp(<StartDateField tripId="t1" startDate={null} />, 'pt-BR');
    await fireEvent.press(screen.getByRole('button', { name: 'Definir a data de ida' }));
    expect(mockPatch).toHaveBeenCalledWith('/v1/trips/{id}', {
      params: { path: { id: 't1' } },
      body: { startDate: '2027-05-20' },
    });
  });
});
