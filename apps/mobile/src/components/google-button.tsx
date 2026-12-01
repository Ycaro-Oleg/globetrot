import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { googleOffered, pickGoogleAccount } from '../lib/google';
import { useSession } from '../lib/session';
import { useFinishFunnel } from '../lib/use-finish';
import { Button } from './button';
import { FieldError } from './screen';
import { Text } from './text';

/** "Continue with Google" on Android, when the server offers it; then the same funnel as an email sign-up. */
export function GoogleButton() {
  const t = useTranslations('mobile.auth');
  const tc = useTranslations('mobile.common');
  const { auth } = useSession();
  const finish = useFinishFunnel();
  const offered = useQuery({
    queryKey: ['google-offered'],
    queryFn: googleOffered,
    staleTime: 10 * 60_000,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!offered.data) return null;

  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      const idToken = await pickGoogleAccount();
      if (!idToken) return;
      const result = await auth.signInWithGoogle(idToken);
      if (result.ok) await finish(result.value);
      else setError(result.error === 'network' ? tc('offline') : tc('error'));
    } catch {
      setError(tc('error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <Button label={t('google')} variant="secondary" busy={busy} onPress={() => void go()} />
      <FieldError message={error} />
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
        {t('or')}
      </Text>
    </View>
  );
}
