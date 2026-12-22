import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import type { SaveState } from '../../lib/route-store';
import { useTheme } from '../../lib/theme';
import { Button } from '../button';
import { Icon } from '../icon';
import { Text } from '../text';

/** Whether the route is on the server. A failed save stays on the screen, with a way to try it now. */
export function SaveStatus({ save, onRetry }: { save: SaveState; onRetry: () => void }) {
  const theme = useTheme();
  const t = useTranslations('mobile');
  if (save === 'failed')
    return (
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 }}
        accessibilityLiveRegion="polite"
      >
        <Icon name="offline" size={16} color={theme.color.danger} />
        <Text variant="caption" tone="danger" style={{ flexShrink: 1 }}>
          {t('board.saveFailed')}
        </Text>
        <Button label={t('common.retry')} variant="ghost" onPress={onRetry} />
      </View>
    );
  return (
    <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
      {save === 'saving' ? t('board.saving') : save === 'saved' ? t('board.saved') : ''}
    </Text>
  );
}
