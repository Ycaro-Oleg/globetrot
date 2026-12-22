import { PASSWORD_MIN_LENGTH } from '@globetrot/domain';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { GoogleButton } from '../components/google-button';
import { FieldError, Screen } from '../components/screen';
import { Text } from '../components/text';
import { PasswordField } from '../components/password-field';
import { TextField } from '../components/text-field';
import type { AuthError } from '../lib/auth';
import { webPage } from '../lib/env';
import { setPendingSignUp } from '../lib/pending-signup';
import { useSession } from '../lib/session';
import { useFinishFunnel } from '../lib/use-finish';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignUp() {
  const t = useTranslations('mobile.auth');
  const tc = useTranslations('mobile.common');
  const ta = useTranslations('auth.signup');
  const { auth } = useSession();
  const finish = useFinishFunnel();
  const [canGoBack] = useState(() => router.canGoBack());
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const message = (e: AuthError) =>
    e === 'network' ? tc('offline') : e === 'unknown' ? tc('error') : t(`errors.${e}`);

  const submit = async () => {
    if (busy) return;
    if (!name.trim()) return setError(t('errors.name'));
    if (!EMAIL.test(email.trim())) return setError(t('errors.email'));
    if (password.length < PASSWORD_MIN_LENGTH) return setError(t('errors.weak'));
    setError(null);
    setBusy(true);
    const result = await auth.signUp(name, email, password);
    if (!result.ok) setError(message(result.error));
    else if (result.value) await finish(result.value).catch(() => setError(tc('error')));
    else {
      await setPendingSignUp(email.trim(), password);
      router.replace({ pathname: '/verify', params: { email: email.trim() } });
    }
    setBusy(false);
  };

  const link = (path: string) =>
    function LegalLink(chunks: ReactNode) {
      return (
        <Text
          variant="caption"
          accessibilityRole="link"
          style={{ textDecorationLine: 'underline' }}
          onPress={() => void WebBrowser.openBrowserAsync(webPage(path))}
        >
          {chunks}
        </Text>
      );
    };

  return (
    <Screen
      back={canGoBack}
      brand
      footer={
        <>
          <FieldError message={error} />
          <Button label={t('createAccount')} onPress={() => void submit()} busy={busy} />
          <Text variant="caption" tone="secondary" style={{ textAlign: 'center' }}>
            {ta.rich('terms', { terms: link('/terms'), privacy: link('/privacy') })}
          </Text>
          <Button
            label={t('haveAccount')}
            variant="ghost"
            onPress={() => router.replace('/sign-in')}
          />
        </>
      }
    >
      <Text variant="hero">{t('signUpTitle')}</Text>
      <Text variant="body" tone="secondary" style={{ marginTop: -8 }}>
        {t('signUpBody')}
      </Text>
      <GoogleButton />
      <TextField
        label={t('name')}
        value={name}
        onChangeText={setName}
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
        returnKeyType="next"
      />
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
        autoComplete="new-password"
        textContentType="newPassword"
        hint={t('passwordHint', { min: PASSWORD_MIN_LENGTH })}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
      />
    </Screen>
  );
}
