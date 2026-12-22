import { act, fireEvent, screen } from '@testing-library/react-native';
import { Keyboard, StyleSheet, type KeyboardEvent } from 'react-native';
import { Button } from '../components/button';
import { SnackbarProvider, useSnackbar } from '../components/snackbar';
import { renderApp } from './render';

const Say = () => {
  const { show } = useSnackbar();
  return <Button label="Say" onPress={() => show({ message: 'Hello' })} />;
};

it('shows the message above the open keyboard', async () => {
  const listeners = new Map<string, (event: KeyboardEvent) => void>();
  jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener) => {
    listeners.set(name, listener);
    return { remove: jest.fn() } as never;
  });
  await renderApp(
    <SnackbarProvider>
      <Say />
    </SnackbarProvider>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Say' }));
  const bottom = () => {
    let node = screen.getByText('Hello').parent;
    while (node && StyleSheet.flatten(node.props.style)?.position !== 'absolute')
      node = node.parent;
    return StyleSheet.flatten(node?.props.style).bottom;
  };
  expect(bottom()).toBe(76);
  await act(async () =>
    listeners.get('keyboardDidShow')?.({ endCoordinates: { height: 300 } } as KeyboardEvent),
  );
  expect(bottom()).toBe(316);
  await act(async () => listeners.get('keyboardDidHide')?.({} as KeyboardEvent));
  expect(bottom()).toBe(76);
});
