/**
 * Waiting for the email to be confirmed. When the person comes back to the app (or taps "I have confirmed"), it
 * signs in with what they typed a moment ago, kept in memory only, and carries on with the funnel.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { FieldError, Screen } from '../components/screen';
import { Text } from '../components/text';
import { clearPendingSignUp, getPendingSignUp } from '../lib/pending-signup';
import { useSession } from '../lib/session';
import { useFinishFunnel } from '../lib/use-finish';

export default function Verify() {
  const t = useTranslations('mobile.auth');
  const tc = useTranslations('mobile.common');
  const { email = '' } = useLocalSearchParams<{ email: string }>();
  const { auth } = useSession();
  const finish = useFinishFunnel();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const trying = useRef(false);

  const attempt = useCallback(
    async (manual: boolean) => {
      const pending = getPendingSignUp();
      if (!pending) {
        if (manual) router.replace('/sign-in');
        return;
      }
      if (trying.current) return;
      trying.current = true;
      setBusy(manual);
      const result = await auth.signIn(pending.email, pending.password);
      trying.current = false;
      setBusy(false);
      if (result.ok) {
        clearPendingSignUp();
        await finish(result.value);
      } else if (manual) {
        setNote(
          result.error === 'notVerified'
            ? t('verifyWaiting')
            : result.error === 'network'
              ? tc('offline')
              : tc('error'),
        );
      }
    },
    [auth, finish, t, tc],
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void attempt(false);
    });
    return () => sub.remove();
  }, [attempt]);

  return (
    <Screen
      brand
      footer={
        <>
          <Button label={t('verifyCheck')} onPress={() => void attempt(true)} busy={busy} />
          <Button
            label={t('verifyResend')}
            variant="ghost"
            onPress={() =>
              void auth
                .resendVerification(email)
                .then((r) =>
                  setNote(
                    r.ok
                      ? t('verifySent')
                      : r.error === 'tooMany'
                        ? t('errors.tooMany')
                        : tc('error'),
                  ),
                )
            }
          />
        </>
      }
    >
      <Text
        style={{ fontSize: 56, lineHeight: 64 }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        ✉️
      </Text>
      <Text variant="display">{t('verifyTitle')}</Text>
      <Text variant="body" tone="secondary">
        {t('verifyBody', { email })}
      </Text>
      <FieldError message={note} />
    </Screen>
  );
}
