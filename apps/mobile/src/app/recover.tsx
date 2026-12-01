import { useLocalSearchParams } from 'expo-router';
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
  const [email, setEmail] = useState(params.email ?? '');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const result = await auth.requestReset(email);
    setBusy(false);
    setNote(
      result.ok
        ? t('recoverSent', { email: email.trim() })
        : result.error === 'tooMany'
          ? t('errors.tooMany')
          : tc('error'),
    );
  };
  return (
    <Screen
      footer={
        <Button
          label={t('recoverSubmit')}
          onPress={() => void submit()}
          busy={busy}
          disabled={!email}
        />
      }
    >
      <Text variant="display">{t('recoverTitle')}</Text>
      <Text variant="body" tone="secondary">
        {t('recoverBody')}
      </Text>
      <TextField
        label={t('email')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <FieldError message={note} />
    </Screen>
  );
}
