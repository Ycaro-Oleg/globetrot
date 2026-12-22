import type { GestureResponderEvent } from 'react-native';
import { useTheme } from '../lib/theme';
import { Icon, type IconName } from './icon';
import { PressableScale } from './pressable-scale';

/** A 48 dp round button with an icon; `label` is what a screen reader says. */
export function IconButton({
  icon,
  label,
  onPress,
  variant = 'tint',
  disabled,
  selected,
}: {
  icon: IconName;
  label: string;
  onPress: (event: GestureResponderEvent) => void;
  /** `tint` sits on a card, `plain` has no fill, `floating` sits over a photo or the map. */
  variant?: 'tint' | 'plain' | 'floating';
  disabled?: boolean;
  selected?: boolean;
}) {
  const theme = useTheme();
  const background = selected
    ? theme.color.primary
    : variant === 'tint'
      ? theme.color.primaryTint
      : variant === 'floating'
        ? theme.color.card
        : 'transparent';
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, ...(selected === undefined ? {} : { selected }) }}
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: background,
        opacity: disabled ? 0.4 : 1,
        boxShadow:
          variant === 'floating' && !theme.dark ? '0 4px 14px rgba(17, 17, 17, 0.16)' : undefined,
      }}
    >
      <Icon name={icon} color={selected ? theme.color.onPrimary : theme.color.text} />
    </PressableScale>
  );
}
