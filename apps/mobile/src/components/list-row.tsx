import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../lib/theme';
import { Icon, type IconName } from './icon';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/** A row of a list inside one bordered `Group`: icon, title, a second line, and what is on the right. */
export function ListRow({
  icon,
  title,
  detail,
  value,
  trailing,
  onPress,
  danger,
}: {
  icon?: IconName;
  title: string;
  detail?: string | null;
  /** Short text on the right (the current setting). */
  value?: string | null;
  /** A control on the right, in place of the arrow. */
  trailing?: ReactNode;
  onPress?: () => void;
  danger?: boolean;
}) {
  const theme = useTheme();
  const body = (
    <>
      {icon ? (
        <Icon name={icon} color={danger ? theme.color.danger : theme.color.textSecondary} />
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" tone={danger ? 'danger' : 'primary'}>
          {title}
        </Text>
        {detail ? (
          <Text variant="caption" tone="secondary">
            {detail}
          </Text>
        ) : null}
      </View>
      {value ? (
        // Long at a large text size: it wraps, and the title keeps its half of the row.
        <Text variant="label" tone="secondary" style={{ maxWidth: '50%', textAlign: 'right' }}>
          {value}
        </Text>
      ) : null}
      {trailing ??
        (onPress ? <Icon name="next" size={18} color={theme.color.textTertiary} /> : null)}
    </>
  );
  const layout = {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  } as const;
  if (!onPress) return <View style={layout}>{body}</View>;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, value, detail].filter(Boolean).join(', ')}
      style={layout}
    >
      {body}
    </PressableScale>
  );
}

/** One bordered card holding rows, with a hairline between them. */
export function Group({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const rows = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <View
      style={{
        backgroundColor: theme.color.card,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.color.hairline,
        overflow: 'hidden',
      }}
    >
      {rows.map((row, i) => (
        <View
          key={i}
          style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: theme.color.hairline }}
        >
          {row}
        </View>
      ))}
    </View>
  );
}
