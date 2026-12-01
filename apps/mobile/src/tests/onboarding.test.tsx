import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderApp } from './render';
import Onboarding from '../app/onboarding';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.mock('../lib/i18n', () => ({ useLocale: () => ({ locale: 'pt-BR', setLocale: jest.fn() }) }));
jest.mock('../lib/client-config', () => ({
  useClientConfig: () => ({
    version: 1,
    features: { pip: false, community: false, interestList: false },
    partners: {},
  }),
}));

describe('onboarding', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('asks how the person plans, moves on after an answer, and Skip goes to the offer', async () => {
    await renderApp(<Onboarding />, 'pt-BR');
    expect(await screen.findByText('Como você planeja suas viagens hoje?')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Passo 1 de 9' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Anotações no celular' }));
    await act(async () => {
      jest.runAllTimers();
    });
    expect(await screen.findByText('Veja a viagem inteira em um mapa')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Pular' }));
    expect(router.push).toHaveBeenCalledWith('/offer');
  });

  it('offers the catalog destinations and "not sure yet"', async () => {
    await renderApp(<Onboarding />, 'pt-BR');
    await fireEvent.press(await screen.findByRole('radio', { name: 'Quero começar a planejar' }));
    await act(async () => {
      jest.runAllTimers();
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Para onde você quer ir?')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Japão' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Ainda não sei' })).toBeTruthy();
  });
});
