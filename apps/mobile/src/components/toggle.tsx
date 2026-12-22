import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../lib/theme';

const WIDTH = 48;
const HEIGHT = 28;
const KNOB = 20;

/**
 * How a switch looks, never the switch itself: the row around it is what a finger and a screen reader meet. Drawn
 * here because the system's thumb takes one colour, and it vanished into the card in the dark (and when off).
 */
export function Toggle({ value }: { value: boolean }) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const at = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    at.set(withTiming(value ? 1 : 0, { duration: reduced ? 0 : 160 }));
  }, [at, reduced, value]);
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: at.get() * (WIDTH - HEIGHT) }],
  }));
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: WIDTH,
        height: HEIGHT,
        borderRadius: HEIGHT / 2,
        borderWidth: 2,
        borderColor: value ? theme.color.primary : theme.color.textTertiary,
        backgroundColor: value ? theme.color.primary : 'transparent',
        justifyContent: 'center',
        paddingHorizontal: (HEIGHT - KNOB) / 2 - 2,
      }}
    >
      <Animated.View
        style={[
          {
            width: KNOB,
            height: KNOB,
            borderRadius: KNOB / 2,
            backgroundColor: value ? theme.color.onPrimary : theme.color.textTertiary,
          },
          knob,
        ]}
      />
    </View>
  );
}
