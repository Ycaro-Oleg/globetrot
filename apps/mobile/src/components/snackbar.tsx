/**
 * One short message at the foot of the screen, with an optional action (Undo, Retry). It says what a tap did or why
 * it did not work, so no screen needs its own error line for actions.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Keyboard, Platform, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../lib/theme';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

export interface Snack {
  message: string;
  action?: { label: string; onPress: () => void };
}

type Shown = (Snack & { id: number }) | null;
const SnackbarContext = createContext<{ show: (snack: Snack) => void }>({ show: () => {} });
const ShownContext = createContext<{ snack: Shown; close: () => void }>({
  snack: null,
  close: () => {},
});

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Shown>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const count = useRef(0);

  const show = useCallback((next: Snack) => {
    if (timer.current) clearTimeout(timer.current);
    count.current += 1;
    setSnack({ ...next, id: count.current });
    // Longer when there is something to tap (WCAG 2.2.1 asks for time; the action also exists on the screen).
    timer.current = setTimeout(() => setSnack(null), next.action ? 7000 : 4000);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const value = useMemo(() => ({ show }), [show]);
  const shown = useMemo(() => ({ snack, close: () => setSnack(null) }), [snack]);

  return (
    <SnackbarContext.Provider value={value}>
      <ShownContext.Provider value={shown}>
        {children}
        {/* Clear of the tab bar on every screen, so it never covers the navigation. */}
        <SnackbarHost lift={76} />
      </ShownContext.Provider>
    </SnackbarContext.Provider>
  );
}

/** How far the keyboard reaches up the screen, 0 while it is closed. */
function useKeyboardTop() {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(() =>
    Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0,
  );
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (event) =>
      setHeight(event.endCoordinates.height),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  // Android measures it from the navigation bar up, iOS from the edge of the screen.
  return height > 0 ? height + (Platform.OS === 'android' ? insets.bottom : 0) : 0;
}

/** Where the message shows. A modal window covers the app's own host, so each `Sheet` brings one of its own. */
export function SnackbarHost({ lift }: { lift: number }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keyboard = useKeyboardTop();
  const { snack, close } = useContext(ShownContext);
  if (!snack) return null;
  const { message, action } = snack;
  return (
    <Animated.View
      key={snack.id}
      entering={reduced ? undefined : FadeIn.duration(160)}
      exiting={reduced ? undefined : FadeOut.duration(120)}
      accessibilityLiveRegion="polite"
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: keyboard > 0 ? keyboard + 16 : insets.bottom + lift,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 52,
          paddingLeft: 18,
          paddingRight: action ? 6 : 18,
          paddingVertical: 6,
          borderRadius: 14,
          backgroundColor: theme.color.primary,
        }}
      >
        <Text variant="label" tone="onPrimary" style={{ flex: 1 }}>
          {message}
        </Text>
        {action ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              action.onPress();
              close();
            }}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 }}
          >
            <Text variant="label" tone="onPrimary" style={{ textDecorationLine: 'underline' }}>
              {action.label}
            </Text>
          </PressableScale>
        ) : null}
      </View>
    </Animated.View>
  );
}

export const useSnackbar = () => useContext(SnackbarContext);
