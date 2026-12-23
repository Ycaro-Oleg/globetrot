import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslations } from 'use-intl';
import { googleOffered, pickGoogleAccount } from '../lib/google';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useFinishFunnel } from '../lib/use-finish';
import { PressableScale } from './pressable-scale';
import { FieldError } from './screen';
import { Text } from './text';

/** Google's own mark, in its own colours, as its sign-in branding asks. */
function GoogleMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

/** "Continue with Google" on Android, when the server offers it; then the same funnel as an email sign-up. */
export function GoogleButton() {
  const t = useTranslations('mobile.auth');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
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
    const problem = await (async () => {
      const idToken = await pickGoogleAccount();
      if (!idToken) return null;
      const result = await auth.signInWithGoogle(idToken);
      if (!result.ok) return result.error === 'network' ? tc('offline') : t('googleFailed');
      await finish(result.value);
      return null;
    })().catch(() => t('googleFailed'));
    setError(problem);
    setBusy(false);
  };

  return (
    <View style={{ gap: 12 }}>
      <PressableScale
        onPress={() => void go()}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={t('google')}
        accessibilityState={{ disabled: busy, busy }}
        style={{
          minHeight: 56,
          borderRadius: theme.radius.button,
          borderWidth: 1,
          borderColor: theme.color.outline,
          backgroundColor: theme.color.card,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          paddingHorizontal: 20,
          paddingVertical: 8,
        }}
      >
        {busy ? <ActivityIndicator color={theme.color.text} /> : <GoogleMark />}
        <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
          {t('google')}
        </Text>
      </PressableScale>
      <FieldError message={error} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: theme.color.rule }} />
        <Text variant="caption" tone="secondary">
          {t('or')}
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: theme.color.rule }} />
      </View>
    </View>
  );
}
