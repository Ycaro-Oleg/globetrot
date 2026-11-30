import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { FieldError, Screen } from '../components/screen';
import { Card, Failed, Loading } from '../components/states';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { problemCode } from '../lib/api';
import { CURRENT_TRIP_KEY } from '../lib/funnel';
import { useTrips } from '../lib/queries';
import { useSession } from '../lib/session';
import { writeJson } from '../lib/storage';
import { useTheme } from '../lib/theme';

type Filter = 'all' | 'active' | 'archived';

export default function Trips() {
  const t = useTranslations('mobile.trips');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('active');
  const trips = useTrips(true);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['trips'] });
  const open = async (id: string) => {
    await writeJson(CURRENT_TRIP_KEY, id);
    await queryClient.invalidateQueries({ queryKey: ['current-trip-id'] });
    router.navigate('/(tabs)');
  };
  const create = async () => {
    setBusy(true);
    const { data, error: failure } = await api.POST('/v1/trips', {
      body: { title: title.trim() },
      headers: { 'Idempotency-Key': `trip-${Date.now().toString(36)}-${title.length}` },
    });
    setBusy(false);
    if (!data) {
      const code = problemCode(failure);
      setError(code === 'TRIP_LIMIT_REACHED' || code === 'PLAN_REQUIRED' ? null : tc('error'));
      if (code === 'TRIP_LIMIT_REACHED' || code === 'PLAN_REQUIRED') router.push('/offer');
      return;
    }
    setTitle('');
    await refresh();
    await open(data.id);
  };
  const archive = async (id: string) => {
    await api.POST('/v1/trips/{id}/archive', { params: { path: { id } } });
    await refresh();
  };

  const list = (trips.data ?? []).filter((trip) =>
    filter === 'all'
      ? true
      : filter === 'archived'
        ? trip.status === 'archived'
        : trip.status !== 'archived',
  );

  return (
    <Screen>
      <Text variant="display">{t('title')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
        {(['active', 'archived', 'all'] as const).map((value) => (
          <Button
            key={value}
            label={t(`filters.${value}`)}
            variant={filter === value ? 'primary' : 'secondary'}
            onPress={() => setFilter(value)}
          />
        ))}
      </View>
      {trips.isLoading ? <Loading /> : null}
      {trips.error ? <Failed onRetry={() => void trips.refetch()} /> : null}
      {list.map((trip) => (
        <Card key={trip.id}>
          <Text variant="heading">{trip.title}</Text>
          {trip.status === 'archived' ? (
            <Text variant="caption" tone="secondary">
              {t('archived')}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button label={t('open')} variant="secondary" onPress={() => void open(trip.id)} />
            </View>
            {trip.status !== 'archived' ? (
              <View style={{ flex: 1 }}>
                <Button
                  label={t('archive')}
                  variant="ghost"
                  onPress={() => void archive(trip.id)}
                />
              </View>
            ) : null}
          </View>
        </Card>
      ))}
      <View
        style={{
          gap: 12,
          padding: 18,
          borderRadius: 24,
          borderWidth: 1,
          borderColor: theme.color.outline,
        }}
      >
        <TextField label={t('titleLabel')} value={title} onChangeText={setTitle} maxLength={120} />
        <FieldError message={error} />
        <Button
          label={t('create')}
          onPress={() => void create()}
          busy={busy}
          disabled={!title.trim()}
        />
      </View>
    </Screen>
  );
}
