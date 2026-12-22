import type { ApiClient, paths } from '@globetrot/api-client';
import type { SupportedLocale } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { ChoiceList } from '../components/choice-list';
import { Group, ListRow } from '../components/list-row';
import { FieldError, Screen } from '../components/screen';
import { Sheet } from '../components/sheet';
import { useSnackbar } from '../components/snackbar';
import { OfflineNote } from '../components/states';
import { SwitchRow } from '../components/switch-row';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { startAt } from '../lib/enter-app';
import { clearAnswers } from '../lib/onboarding';
import { APP_VERSION, webPage } from '../lib/env';
import { useLocale } from '../lib/i18n';
import { enableNotifications, forgetPushToken, permissionGranted } from '../lib/notifications';
import { manageSubscriptions, purchasesAvailable } from '../lib/purchases';
import { useBilling, useMe, useOwnCurrency } from '../lib/queries';
import { useSession } from '../lib/session';
import { readJson } from '../lib/storage';
import { useThemeChoice, type ThemeChoice } from '../lib/theme';
import { useAction } from '../lib/use-action';

const CURRENCIES = ['BRL', 'USD', 'EUR', 'GBP', 'ARS', 'CLP', 'MXN', 'JPY'] as const;
const LANGUAGES = [
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'en', label: 'English' },
] as const;
const THEMES = ['system', 'day', 'red-eye'] as const;
/** Where `notifications.ts` keeps this phone's registration: allowed by the system is not the same as turned on. */
const PUSH_TOKEN_KEY = 'globetrot.push.token';

type Preferences =
  paths['/v1/me/preferences']['get']['responses'][200]['content']['application/json'];
type Reminder = 'weeklyReminder' | 'tripNotifications' | 'departureReminder';

const readPreferences = (api: ApiClient) => async () => {
  const { data, error } = await api.GET('/v1/me/preferences');
  if (error || !data) throw new Error('preferences');
  return data;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text
        variant="label"
        tone="secondary"
        accessibilityRole="header"
        style={{ paddingHorizontal: 4 }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function Settings() {
  const t = useTranslations('mobile.settings');
  const ts = useTranslations('settings');
  const tc = useTranslations('mobile.common');
  const tn = useTranslations('mobile.notifications');
  const { api, signOut } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const { locale, setLocale } = useLocale();
  const { choice, setChoice } = useThemeChoice();
  const queryClient = useQueryClient();
  const me = useMe();
  const billing = useBilling();
  const currency = useOwnCurrency(locale);
  const preferences = useQuery({ queryKey: ['preferences'], queryFn: readPreferences(api) });
  const [sheet, setSheet] = useState<'language' | 'currency' | 'theme' | 'delete' | null>(null);
  const [push, setPush] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([permissionGranted(), readJson<string | null>(PUSH_TOKEN_KEY, null)])
      .then(([granted, token]) => setPush(granted && token !== null))
      .catch(() => undefined);
  }, []);

  /** Changes at once, and goes back to what it was when it could not be saved. */
  const save = async <Key extends 'currency' | Reminder>(key: Key, value: Preferences[Key]) => {
    const before = queryClient.getQueryData<Preferences>(['preferences'])?.[key];
    const write = (next: Preferences[Key]) =>
      queryClient.setQueryData<Preferences>(
        ['preferences'],
        (old) => old && { ...old, [key]: next },
      );
    write(value);
    const result = await run(key, () =>
      api.PATCH('/v1/me/preferences', { body: { [key]: value } }),
    );
    if (!result.ok && before !== undefined) write(before);
  };
  const chooseLanguage = async (next: SupportedLocale) => {
    setSheet(null);
    if (next === locale) return;
    setLocale(next);
    // Emails follow the saved language, so the app does not keep one the server never heard of.
    const result = await run('language', () =>
      api.PATCH('/v1/me/preferences', { body: { locale: next } }),
    );
    if (!result.ok) setLocale(locale);
  };
  const chooseTheme = (next: ThemeChoice) => {
    setSheet(null);
    setChoice(next);
    // The phone keeps its own theme; the server's copy is only for the website.
    void run('theme', () => api.PATCH('/v1/me/preferences', { body: { theme: next } }), {
      quiet: true,
    });
  };

  const togglePush = async (on: boolean) => {
    const result = await run('push', async () => ({
      data: on ? await enableNotifications(api) : await forgetPushToken(api).then(() => 'off'),
    }));
    if (!result.ok) return;
    setPush(result.data === 'granted');
    if (result.data === 'denied')
      show({
        message: tn('denied'),
        action: { label: t('openPhone'), onPress: () => void Linking.openSettings() },
      });
    else if (result.data === 'unregistered' || result.data === 'unavailable')
      show({ message: t('pushSoon') });
  };

  const exportData = async () => {
    const result = await run('export', () => api.GET('/v1/me/export'));
    if (!result.ok || !result.data) return;
    try {
      const file = new File(
        Paths.cache,
        `globetrot-export-${result.data.exportedAt.slice(0, 10)}.json`,
      );
      file.create({ overwrite: true });
      await file.write(JSON.stringify(result.data, null, 2));
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
    } catch {
      show({ message: t('exportFailed') });
    }
  };

  const closeDelete = () => {
    setSheet(null);
    setConfirm('');
    setDeleteError(null);
  };
  const deleteAccount = async () => {
    setDeleteError(null);
    const result = await run(
      'delete',
      () => api.DELETE('/v1/me', { body: { confirmEmail: confirm.trim() } }),
      { quiet: true },
    );
    if (!result.ok)
      return setDeleteError(
        result.code === undefined
          ? tc('offline')
          : result.code === 'SERVICE_UNAVAILABLE'
            ? ts('data.planNotCanceled')
            : tc('error'),
      );
    closeDelete();
    await clearAnswers().catch(() => undefined);
    await signOut().catch(() => undefined);
    startAt('/welcome');
  };

  const openPage = (path: string) =>
    void WebBrowser.openBrowserAsync(webPage(path)).catch(() => show({ message: t('linkFailed') }));

  const saved = preferences.data;
  const unreachable = preferences.error !== null || preferences.fetchStatus === 'paused';
  const provider = billing.data?.provider;
  const store =
    provider === 'app_store' ? 'App Store' : provider === 'play_store' ? 'Google Play' : null;
  const manage = () =>
    void (
      purchasesAvailable()
        ? manageSubscriptions()
        : Linking.openURL(
            provider === 'app_store'
              ? 'https://apps.apple.com/account/subscriptions'
              : 'https://play.google.com/store/account/subscriptions',
          )
    ).catch(() => show({ message: t('linkFailed') }));

  /** "Real brasileiro (BRL)"; a currency picked on the website may not be in the short list, and shows its code. */
  const currencyName = (code: string) => {
    const known = CURRENCIES.find((c) => c === code);
    return known ? `${t(`currencies.${known}`)} (${known})` : code;
  };

  const reminder = (key: Reminder, title: string, detail: string) => (
    <SwitchRow
      title={title}
      detail={detail}
      value={saved?.[key] ?? false}
      disabled={!saved || busy === key}
      onChange={(on) => void save(key, on)}
    />
  );

  return (
    <Screen title={t('title')} onRefresh={() => preferences.refetch()}>
      {unreachable ? <OfflineNote onRetry={() => void preferences.refetch()} /> : null}

      <Section title={t('preferences')}>
        <Group>
          <ListRow
            title={t('language')}
            value={LANGUAGES.find((l) => l.value === locale)?.label ?? null}
            onPress={() => setSheet('language')}
          />
          <ListRow
            title={t('currency')}
            value={currency}
            detail={ts('currencyHelp')}
            onPress={saved ? () => setSheet('currency') : undefined}
          />
          <ListRow
            title={t('theme')}
            value={t(`themes.${choice}`)}
            onPress={() => setSheet('theme')}
          />
        </Group>
      </Section>

      <Section title={t('notifications')}>
        <Group>
          <SwitchRow
            title={t('push')}
            detail={t('pushDetail')}
            value={push}
            disabled={busy === 'push'}
            onChange={(on) => void togglePush(on)}
          />
          {reminder('tripNotifications', t('tripNotices'), t('tripDetail'))}
          {reminder('weeklyReminder', t('weekly'), t('weeklyDetail'))}
          {reminder(
            'departureReminder',
            ts('departureReminder.label'),
            ts('departureReminder.hint'),
          )}
        </Group>
      </Section>

      <Section title={t('data')}>
        <Group>
          <ListRow
            title={t('export')}
            detail={busy === 'export' ? tc('loading') : t('exportDetail')}
            onPress={busy === 'export' ? undefined : () => void exportData()}
          />
          <ListRow danger title={t('deleteAccount')} onPress={() => setSheet('delete')} />
        </Group>
      </Section>

      <Section title={t('legal')}>
        <Group>
          <ListRow title={t('terms')} onPress={() => openPage('/terms')} />
          <ListRow title={t('privacy')} onPress={() => openPage('/privacy')} />
        </Group>
      </Section>
      <Text variant="caption" tone="secondary" style={{ paddingHorizontal: 4 }}>
        {t('version', { version: APP_VERSION })}
      </Text>

      <Sheet open={sheet === 'language'} onClose={() => setSheet(null)} title={t('language')}>
        <ChoiceList
          label={t('language')}
          options={LANGUAGES}
          value={locale}
          onChange={(next) => void chooseLanguage(next)}
        />
      </Sheet>
      <Sheet open={sheet === 'currency'} onClose={() => setSheet(null)} title={t('currency')}>
        <ChoiceList
          label={t('currency')}
          options={[...new Set<string>([currency, ...CURRENCIES])].map((code) => ({
            value: code,
            label: currencyName(code),
          }))}
          value={currency}
          onChange={(next) => {
            setSheet(null);
            if (next !== currency) void save('currency', next);
          }}
        />
      </Sheet>
      <Sheet open={sheet === 'theme'} onClose={() => setSheet(null)} title={t('theme')}>
        <ChoiceList<ThemeChoice>
          label={t('theme')}
          options={THEMES.map((value) => ({ value, label: t(`themes.${value}`) }))}
          value={choice}
          onChange={chooseTheme}
        />
      </Sheet>
      <Sheet
        open={sheet === 'delete'}
        onClose={closeDelete}
        title={t('deleteAccount')}
        footer={
          <Button
            label={t('deleteConfirm')}
            busy={busy === 'delete'}
            disabled={!me.data || confirm.trim().toLowerCase() !== me.data.email.toLowerCase()}
            onPress={() => void deleteAccount()}
          />
        }
      >
        <Text variant="body">{ts('data.deleteBody')}</Text>
        <View style={{ gap: 6 }}>
          {(['deleteList1', 'deleteList2', 'deleteList3'] as const).map((key) => (
            <Text key={key} variant="body" tone="secondary">
              {`• ${ts(`data.${key}`)}`}
            </Text>
          ))}
        </View>
        <Text variant="body">{t('deleteStoreNote')}</Text>
        {store ? (
          <Button label={t('manageSubscription', { store })} variant="secondary" onPress={manage} />
        ) : null}
        <TextField
          label={ts('data.confirmLabel', { email: me.data?.email ?? '' })}
          value={confirm}
          onChangeText={setConfirm}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="email-address"
        />
        <FieldError message={deleteError} />
      </Sheet>
    </Screen>
  );
}
