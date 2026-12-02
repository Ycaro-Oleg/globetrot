import { fireEvent, screen } from '@testing-library/react-native';
import { renderApp } from '../tests/render';
import { OptionCard } from './option-card';

describe('OptionCard', () => {
  it('is a radio with its label and selected state, and answers a press', async () => {
    const onPress = jest.fn();
    await renderApp(<OptionCard emoji="🎒" label="Just me" selected onPress={onPress} />);
    const option = screen.getByRole('radio', { name: 'Just me' });
    expect(option.props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(option);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
