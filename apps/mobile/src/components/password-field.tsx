/**
 * A password input with a "Show password" switch beside it (like the web's sign-up, #296): the text stays hidden
 * until the person asks to see it, and the button says what it will do.
 */
import { useState } from 'react';
import { View, type TextInputProps } from 'react-native';
import { useTranslations } from 'use-intl';
import { PressableScale } from './pressable-scale';
import { Text } from './text';
import { TextField } from './text-field';

export function PasswordField(
  props: Omit<TextInputProps, 'secureTextEntry'> & {
    label: string;
    hint?: string;
    error?: string | null;
  },
) {
  const t = useTranslations('auth');
  const [visible, setVisible] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <TextField {...props} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} />
      <PressableScale
        haptic="selection"
        accessibilityRole="switch"
        accessibilityState={{ checked: visible }}
        accessibilityLabel={t('showPassword')}
        onPress={() => setVisible((v) => !v)}
        style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}
      >
        <Text variant="label" tone="secondary">
          {visible ? t('hidePassword') : t('showPassword')}
        </Text>
      </PressableScale>
    </View>
  );
}
