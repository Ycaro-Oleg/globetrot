import { PASSWORD_MIN_LENGTH } from '@globetrot/domain';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { GoogleButton } from '../components/google-button';
import { FieldError, Screen } from '../components/screen';
import { Text } from '../components/text';
import { PasswordField } from '../components/password-field';
import { TextField } from '../components/text-field';
import type { AuthError } from '../lib/auth';
import { setPendingSignUp } from '../lib/pending-signup';
import { useSession } from '../lib/session';
import { useFinishFunnel } from '../lib/use-finish';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignUp() {
  const t = useTranslations('mobile.auth');
  const tc = useTranslations('mobile.common');
  const { auth } = useSession();
  const finish = useFinishFunnel();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const message = (e: AuthError) =>
    e === 'network' ? tc('offline') : e === 'unknown' ? tc('error') : t(`errors.${e}`);

  const submit = async () => {
    if (!name.trim()) return setError(t('errors.name'));
    if (!EMAIL.test(email.trim())) return setError(t('errors.email'));
    if (password.length < PASSWORD_MIN_LENGTH) return setError(t('errors.weak'));
    setError(null);
    setBusy(true);
    const result = await auth.signUp(name, email, password);
    setBusy(false);
    if (!result.ok) return setError(message(result.error));
    if (result.value) return finish(result.value);
    setPendingSignUp(email.trim(), password);
    router.replace({ pathname: '/verify', params: { email: email.trim() } });
  };

  return (
    <Screen
      footer={
        <>
          <Button label={t('createAccount')} onPress={() => void submit()} busy={busy} />
          <Button
            label={t('haveAccount')}
            variant="ghost"
            onPress={() => router.replace('/sign-in')}
          />
        </>
      }
    >
      <Text variant="display">{t('signUpTitle')}</Text>
      <GoogleButton />
      <TextField
        label={t('name')}
        value={name}
        onChangeText={setName}
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
      />
      <TextField
        label={t('email')}
        value={email}
        onChangeText={setEmail}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <PasswordField
        label={t('password')}
        value={password}
        onChangeText={setPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        hint={t('passwordHint', { min: PASSWORD_MIN_LENGTH })}
      />
      <FieldError message={error} />
    </Screen>
  );
}
