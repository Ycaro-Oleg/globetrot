import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { FieldError, Screen } from '../components/screen';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { useSession } from '../lib/session';

/** Asks for the reset email; choosing the new password happens on the web page the link opens. */
export default function Recover() {
  const t = useTranslations('mobile.auth');
  const tc = useTranslations('mobile.common');
  const params = useLocalSearchParams<{ email?: string }>();
  const { auth } = useSession();
  const [canGoBack] = useState(() => router.canGoBack());
  const [email, setEmail] = useState(params.email ?? '');
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy || !email.trim()) return;
    setError(null);
    setSent(null);
    setBusy(true);
    const result = await auth.requestReset(email);
    setBusy(false);
    if (result.ok) return setSent(t('recoverSent', { email: email.trim() }));
    setError(
      result.error === 'tooMany'
        ? t('errors.tooMany')
        : result.error === 'network'
          ? tc('offline')
          : tc('error'),
    );
  };
  return (
    <Screen
      back={canGoBack}
      brand
      footer={
        <>
          <FieldError message={error} />
          {sent ? (
            <Text variant="label" accessibilityLiveRegion="polite" accessibilityRole="alert">
              {sent}
            </Text>
          ) : null}
          <Button
            label={t('recoverSubmit')}
            onPress={() => void submit()}
            busy={busy}
            disabled={!email.trim()}
          />
        </>
      }
    >
      <Text variant="hero">{t('recoverTitle')}</Text>
      <Text variant="body" tone="secondary">
        {t('recoverBody')}
      </Text>
      <TextField
        label={t('email')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={() => void submit()}
      />
    </Screen>
  );
}
