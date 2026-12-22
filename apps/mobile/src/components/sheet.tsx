/** A bottom sheet for a short form or a menu: drag the handle, tap outside or press back to close it. */
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  SlideInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { IconButton } from './icon-button';
import { SnackbarHost } from './snackbar';
import { Text } from './text';

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {open ? (
        <SheetBody onClose={onClose} title={title} footer={footer}>
          {children}
        </SheetBody>
      ) : null}
    </Modal>
  );
}

function SheetBody({
  onClose,
  title,
  children,
  footer,
}: {
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile.common');
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const drag = useSharedValue(0);
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }] }));
  const pan = Gesture.Pan()
    .onUpdate((event) => {
      drag.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      // Past a third of a thumb's travel, or thrown down: it closes. Otherwise it settles back.
      if (event.translationY > 120 || event.velocityY > 800) scheduleOnRN(onClose);
      else drag.set(withTiming(0, { duration: 180 }));
    });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable
          onPress={onClose}
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(17, 17, 17, 0.5)' }}
        />
        <Animated.View
          entering={reduced ? undefined : SlideInDown.duration(260)}
          style={[
            {
              maxHeight: '88%',
              backgroundColor: theme.color.card,
              borderTopLeftRadius: theme.radius.sheet,
              borderTopRightRadius: theme.radius.sheet,
              paddingTop: insets.top > 0 ? 0 : 4,
            },
            moved,
          ]}
        >
          <GestureDetector gesture={pan}>
            <View>
              <View
                style={{
                  alignSelf: 'center',
                  width: 40,
                  height: 4,
                  borderRadius: 2,
                  marginTop: 10,
                  backgroundColor: theme.color.outline,
                }}
              />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingLeft: 20,
                  paddingRight: 10,
                  paddingTop: 6,
                }}
              >
                <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
                  {title}
                </Text>
                <IconButton
                  icon="close"
                  variant="plain"
                  label={t('close')}
                  onPress={() => onClose()}
                />
              </View>
            </View>
          </GestureDetector>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 8,
              paddingBottom: footer ? 16 : insets.bottom + 20,
              gap: 16,
            }}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View
              style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 16 }}
            >
              {footer}
            </View>
          ) : null}
        </Animated.View>
        <SnackbarHost lift={16} />
      </KeyboardAvoidingView>
    </GestureHandlerRootView>
  );
}
