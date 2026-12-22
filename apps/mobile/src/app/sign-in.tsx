import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { GoogleButton } from '../components/google-button';
import { FieldError, Screen } from '../components/screen';
import { Text } from '../components/text';
import { PasswordField } from '../components/password-field';
import { TextField } from '../components/text-field';
import { setPendingSignUp } from '../lib/pending-signup';
import { useSession } from '../lib/session';
import { useFinishFunnel } from '../lib/use-finish';

export default function SignIn() {
  const t = useTranslations('mobile.auth');
  const tc = useTranslations('mobile.common');
  const { auth } = useSession();
  const finish = useFinishFunnel();
  const [canGoBack] = useState(() => router.canGoBack());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy || !email || !password) return;
    setError(null);
    setBusy(true);
    const result = await auth.signIn(email, password);
    if (result.ok) await finish(result.value).catch(() => setError(tc('error')));
    else if (result.error === 'notVerified') {
      // Kept like a sign-up's, so "I have confirmed" signs in without typing it all again.
      await setPendingSignUp(email.trim(), password);
      router.push({ pathname: '/verify', params: { email: email.trim() } });
    } else {
      setError(
        result.error === 'network'
          ? tc('offline')
          : result.error === 'unknown'
            ? tc('error')
            : t(`errors.${result.error}`),
      );
    }
    setBusy(false);
  };

  return (
    <Screen
      back={canGoBack}
      brand
      footer={
        <>
          <FieldError message={error} />
          <Button
            label={t('signIn')}
            onPress={() => void submit()}
            busy={busy}
            disabled={!email || !password}
          />
          <Button
            label={t('noAccount')}
            variant="ghost"
            onPress={() => router.replace('/onboarding')}
          />
        </>
      }
    >
      <Text variant="hero">{t('signInTitle')}</Text>
      <GoogleButton />
      <TextField
        label={t('email')}
        value={email}
        onChangeText={setEmail}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
      />
      <PasswordField
        label={t('password')}
        value={password}
        onChangeText={setPassword}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
      />
      <Button
        label={t('forgot')}
        variant="ghost"
        onPress={() => router.push({ pathname: '/recover', params: { email: email.trim() } })}
      />
    </Screen>
  );
}
