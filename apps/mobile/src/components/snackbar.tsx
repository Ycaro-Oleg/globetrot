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
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../lib/theme';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

export interface Snack {
  message: string;
  action?: { label: string; onPress: () => void };
}

const SnackbarContext = createContext<{ show: (snack: Snack) => void }>({ show: () => {} });

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [snack, setSnack] = useState<(Snack & { id: number }) | null>(null);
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

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      {snack ? (
        <Animated.View
          key={snack.id}
          entering={reduced ? undefined : FadeIn.duration(160)}
          exiting={reduced ? undefined : FadeOut.duration(120)}
          accessibilityLiveRegion="polite"
          pointerEvents="box-none"
          // Clear of the tab bar on every screen, so it never covers the navigation.
          style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 76 }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 52,
              paddingLeft: 18,
              paddingRight: snack.action ? 6 : 18,
              paddingVertical: 6,
              borderRadius: 14,
              backgroundColor: theme.color.primary,
            }}
          >
            <Text variant="label" tone="onPrimary" style={{ flex: 1 }}>
              {snack.message}
            </Text>
            {snack.action ? (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={snack.action.label}
                onPress={() => {
                  snack.action?.onPress();
                  setSnack(null);
                }}
                style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 }}
              >
                <Text variant="label" tone="onPrimary" style={{ textDecorationLine: 'underline' }}>
                  {snack.action.label}
                </Text>
              </PressableScale>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </SnackbarContext.Provider>
  );
}

export const useSnackbar = () => useContext(SnackbarContext);
