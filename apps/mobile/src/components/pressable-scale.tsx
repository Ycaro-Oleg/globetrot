import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cubicBezier, useReducedMotion, type CSSStyle } from 'react-native-reanimated';

const press = (pressed: boolean, reduced: boolean): CSSStyle<ViewStyle> => ({
  transform: [{ scale: pressed && !reduced ? 0.97 : 1 }],
  opacity: pressed && reduced ? 0.7 : 1,
  transitionProperty: ['transform', 'opacity'],
  transitionDuration: 120,
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
});

/**
 * Press feedback: scales to 0.97 on press-in (120 ms, a CSS transition on the UI thread), commits on release.
 * Reduced motion keeps the press visible through opacity only. `haptic` fires once, on the press that commits.
 */
export function PressableScale({
  children,
  style,
  containerStyle,
  haptic,
  onPress,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Layout of the pressable itself (`flex: 1` in a row); `style` is the part that scales. */
  containerStyle?: StyleProp<ViewStyle>;
  haptic?: 'selection' | 'light';
}) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  return (
    <Pressable
      style={containerStyle}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      pressRetentionOffset={{ top: 12, bottom: 12, left: 12, right: 12 }}
      onPress={(event) => {
        if (haptic === 'selection') void Haptics.selectionAsync();
        if (haptic === 'light') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.(event);
      }}
      {...rest}
    >
      <Animated.View style={[style as CSSStyle<ViewStyle>, press(pressed, reduced)]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}
