import { useRef, useState, type ComponentRef, type Ref } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../lib/theme';
import { Text } from './text';

/** A labelled input, 52 pt tall, with its hint or error read with the label. */
export function TextField({
  label,
  hint,
  error,
  style,
  ref,
  ...rest
}: TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {/* A tap on the label goes to the field, as on the web; screen readers get the label from the field itself. */}
      <Text
        variant="label"
        accessible={false}
        importantForAccessibility="no"
        onPress={() => input.current?.focus()}
      >
        {label}
      </Text>
      <TextInput
        ref={(node) => {
          input.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) ref.current = node;
        }}
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={theme.color.textTertiary}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          {
            minHeight: 52,
            borderRadius: theme.radius.input,
            borderWidth: focused ? 2 : 1,
            borderColor: error
              ? theme.color.danger
              : focused
                ? theme.color.text
                : theme.color.outline,
            backgroundColor: theme.color.card,
            paddingHorizontal: 16,
            fontFamily: theme.font.body,
            fontSize: 16,
            color: theme.color.text,
          },
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="secondary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
