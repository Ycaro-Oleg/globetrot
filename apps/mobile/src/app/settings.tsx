import { useQueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { FieldError, Screen } from '../components/screen';
import { Card } from '../components/states';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { APP_VERSION, webPage } from '../lib/env';
import { useLocale } from '../lib/i18n';
import { enableNotifications, forgetPushToken, permissionGranted } from '../lib/notifications';
import { useMe } from '../lib/queries';
import { useSession } from '../lib/session';
import { useThemeChoice, type ThemeChoice } from '../lib/theme';

const CURRENCIES = ['USD', 'BRL', 'EUR', 'GBP', 'ARS', 'CLP', 'MXN', 'JPY'];

function Choice<T extends string>({
  value,
  options,
  label,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  label: string;
  onChange: (v: T) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {options.map((o) => (
          <Button
            key={o.value}
            label={o.label}
            variant={value === o.value ? 'primary' : 'secondary'}
            onPress={() => onChange(o.value)}
          />
        ))}
      </View>
    </View>
  );
}

export default function Settings() {
  const t = useTranslations('mobile.settings');
  const tc = useTranslations('mobile.common');
  const { api, signOut } = useSession();
  const { locale, setLocale } = useLocale();
  const { choice, setChoice } = useThemeChoice();
  const me = useMe();
  const queryClient = useQueryClient();
  const [currency, setCurrency] = useState('USD');
  const [notifications, setNotifications] = useState(false);
  const [weekly, setWeekly] = useState(true);
  const [tripNotices, setTripNotices] = useState(true);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.GET('/v1/me/preferences').then(({ data }) => {
      if (!data) return;
      setCurrency(data.currency);
      setWeekly(data.weeklyReminder);
      setTripNotices(data.tripNotifications);
    });
    void permissionGranted().then(setNotifications);
  }, [api]);

  const save = (body: {
    locale?: 'en' | 'pt-BR';
    currency?: string;
    theme?: 'day' | 'red-eye' | 'system';
    weeklyReminder?: boolean;
    tripNotifications?: boolean;
  }) =>
    api
      .PATCH('/v1/me/preferences', { body })
      .then(() => queryClient.invalidateQueries({ queryKey: ['preferences'] }));

  const exportData = async () => {
    const { data } = await api.GET('/v1/me/export');
    if (!data) return setError(tc('error'));
    const file = new File(Paths.cache, `globetrot-export-${data.exportedAt.slice(0, 10)}.json`);
    file.create({ overwrite: true });
    file.write(JSON.stringify(data, null, 2));
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
  };

  const deleteAccount = async () => {
    setDeleting(true);
    const { error: failure } = await api.DELETE('/v1/me', {
      body: { confirmEmail: confirm.trim() },
    });
    setDeleting(false);
    if (failure) return setError(tc('error'));
    queryClient.clear();
    await signOut();
    router.replace('/welcome');
  };

  return (
    <Screen>
      <Text variant="display">{t('title')}</Text>
      <Card>
        <Choice
          label={t('language')}
          value={locale}
          options={[
            { value: 'en', label: 'English' },
            { value: 'pt-BR', label: 'Português' },
          ]}
          onChange={(next) => {
            setLocale(next);
            void save({ locale: next });
          }}
        />
        <Choice
          label={t('currency')}
          value={currency}
          options={CURRENCIES.map((c) => ({ value: c, label: c }))}
          onChange={(next) => {
            setCurrency(next);
            void save({ currency: next });
          }}
        />
        <Choice<ThemeChoice>
          label={t('theme')}
          value={choice}
          options={(['system', 'day', 'red-eye'] as const).map((v) => ({
            value: v,
            label: t(`themes.${v}`),
          }))}
          onChange={(next) => {
            setChoice(next);
            void save({ theme: next });
          }}
        />
      </Card>
      <Card>
        <Text variant="label" tone="secondary">
          {t('notifications')}
        </Text>
        <Button
          label={notifications ? t('notificationsOn') : t('notificationsOff')}
          variant={notifications ? 'primary' : 'secondary'}
          onPress={() => {
            if (notifications) void forgetPushToken(api).then(() => setNotifications(false));
            else void enableNotifications(api).then((o) => setNotifications(o === 'granted'));
          }}
        />
        <Choice
          label={t('weekly')}
          value={weekly ? 'on' : 'off'}
          options={[
            { value: 'on', label: t('notificationsOn') },
            { value: 'off', label: t('notificationsOff') },
          ]}
          onChange={(next) => {
            setWeekly(next === 'on');
            void save({ weeklyReminder: next === 'on' });
          }}
        />
        <Choice
          label={t('tripNotices')}
          value={tripNotices ? 'on' : 'off'}
          options={[
            { value: 'on', label: t('notificationsOn') },
            { value: 'off', label: t('notificationsOff') },
          ]}
          onChange={(next) => {
            setTripNotices(next === 'on');
            void save({ tripNotifications: next === 'on' });
          }}
        />
      </Card>
      <Card>
        <Text variant="label" tone="secondary">
          {t('data')}
        </Text>
        <Button label={t('export')} variant="secondary" onPress={() => void exportData()} />
        <Text variant="body" tone="secondary">
          {t('deleteBody', { email: me.data?.email ?? '' })}
        </Text>
        <Text variant="caption" tone="secondary">
          {t('deleteStoreNote')}
        </Text>
        <TextField
          label={t('deleteAccount')}
          value={confirm}
          onChangeText={setConfirm}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <FieldError message={error} />
        <Button
          label={t('deleteConfirm')}
          variant="secondary"
          busy={deleting}
          disabled={!me.data || confirm.trim().toLowerCase() !== me.data.email.toLowerCase()}
          onPress={() => void deleteAccount()}
        />
      </Card>
      <Card>
        <Text variant="label" tone="secondary">
          {t('legal')}
        </Text>
        <Button
          label={t('terms')}
          variant="ghost"
          onPress={() => void WebBrowser.openBrowserAsync(webPage('/terms'))}
        />
        <Button
          label={t('privacy')}
          variant="ghost"
          onPress={() => void WebBrowser.openBrowserAsync(webPage('/privacy'))}
        />
        <Text variant="caption" tone="tertiary">
          {t('version', { version: APP_VERSION })}
        </Text>
      </Card>
    </Screen>
  );
}
