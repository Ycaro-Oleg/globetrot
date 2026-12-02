import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { onboardingDone } from '../lib/onboarding';
import { useSession } from '../lib/session';

/** First stop: signed in goes to the app; a returning visitor to sign in; someone new to the welcome. */
export default function Index() {
  const { status } = useSession();
  const [done, setDone] = useState<boolean | null>(null);
  useEffect(() => {
    void onboardingDone().then(setDone);
  }, []);
  if (status === 'signedIn') return <Redirect href="/(tabs)" />;
  if (done === null) return null;
  return <Redirect href={done ? '/sign-in' : '/welcome'} />;
}
