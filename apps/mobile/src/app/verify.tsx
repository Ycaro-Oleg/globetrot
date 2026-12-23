/**
 * Waiting for the email to be confirmed. When the person comes back to the app (or taps "I have confirmed"), it
 * signs in with what they typed a moment ago, kept in memory only, and carries on with the funnel. If the phone closed
 * the app in between, the address is still here and the screen asks for the password.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { PasswordField } from '../components/password-field';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import type { AuthError } from '../lib/auth';
import { clearPendingSignUp, getPendingSignUp } from '../lib/pending-signup';
import { useSession } from '../lib/session';
import { useFinishFunnel } from '../lib/use-finish';

export default function Verify() {
  const t = useTranslations('mobile.auth');
  const tc = useTranslations('mobile.common');
  const { email = '' } = useLocalSearchParams<{ email: string }>();
  const { auth } = useSession();
  const finish = useFinishFunnel();
  // The password kept in memory is for this address only.
  const [kept] = useState(() => {
    const pending = getPendingSignUp();
    return pending?.email === email ? pending.password : null;
  });
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState<'check' | 'resend' | null>(null);
  const trying = useRef(false);

  const explain = (error: AuthError) =>
    error === 'notVerified'
      ? { text: t('verifyWaiting'), bad: false }
      : {
          text:
            error === 'network'
              ? tc('offline')
              : error === 'invalid' || error === 'tooMany'
                ? t(`errors.${error}`)
                : tc('error'),
          bad: true,
        };

  const attempt = async (manual: boolean) => {
    const password = kept ?? typed;
    if (!password || trying.current) return;
    trying.current = true;
    if (manual) setBusy('check');
    const result = await auth.signIn(email, password);
    if (result.ok) {
      await finish(result.value).catch(() => setNote({ text: tc('error'), bad: true }));
    } else if (manual) setNote(explain(result.error));
    trying.current = false;
    setBusy(null);
  };

  const back = useEffectEvent(() => {
    // Only with the password they signed up with: a half-typed one would count as a wrong try.
    if (kept) void attempt(false);
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') back();
    });
    return () => sub.remove();
  }, []);

  const resend = async () => {
    setBusy('resend');
    const result = await auth.resendVerification(email);
    setNote(result.ok ? { text: t('verifySent'), bad: false } : explain(result.error));
    setBusy(null);
  };

  return (
    <Screen
      brand
      footer={
        <>
          {note ? (
            <Text
              variant="label"
              tone={note.bad ? 'danger' : 'primary'}
              accessibilityLiveRegion="polite"
              accessibilityRole="alert"
              style={{ textAlign: 'center' }}
            >
              {note.text}
            </Text>
          ) : null}
          <Button
            label={t('verifyCheck')}
            onPress={() => void attempt(true)}
            busy={busy === 'check'}
            disabled={!kept && !typed}
          />
          <Button
            label={t('verifyResend')}
            variant="ghost"
            busy={busy === 'resend'}
            onPress={() => void resend()}
          />
        </>
      }
    >
      <Text
        style={{ fontSize: 56, lineHeight: 68, marginTop: 16 }}
        accessibilityElementsHidden
        importantForAccessibility="no"
        maxFontSizeMultiplier={1}
      >
        ✉️
      </Text>
      <Text variant="hero">{t('verifyTitle')}</Text>
      <View style={{ gap: 8 }}>
        <Text variant="body" tone="secondary">
          {t('verifyBody', { email })}
        </Text>
        <Text variant="body" tone="secondary">
          {t('verifySpam')}
        </Text>
      </View>
      {kept ? null : (
        <PasswordField
          label={t('password')}
          value={typed}
          onChangeText={setTyped}
          autoComplete="current-password"
          textContentType="password"
          hint={t('verifyPassword')}
          returnKeyType="done"
          onSubmitEditing={() => void attempt(true)}
        />
      )}
      <View style={{ alignItems: 'flex-start', marginLeft: -20 }}>
        <Button
          label={t('verifyOther')}
          variant="ghost"
          onPress={() => void clearPendingSignUp().then(() => router.replace('/sign-up'))}
        />
      </View>
    </Screen>
  );
}
