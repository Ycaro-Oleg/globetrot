import { Redirect } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { enterApp } from '../lib/enter-app';
import { onboardingDone } from '../lib/onboarding';
import { pendingEmail } from '../lib/pending-signup';
import { useSession } from '../lib/session';
import { useKeptFirstTrip } from '../lib/use-finish';

/**
 * First stop: signed in goes to the app; someone whose email still waits to be confirmed goes back to that; a
 * returning visitor to sign in; someone new to the welcome.
 */
export default function Index() {
  const { status } = useSession();
  const keptFirstTrip = useKeptFirstTrip();
  const [visitor, setVisitor] = useState<{ email: string | null; done: boolean } | null>(null);
  const open = useEffectEvent(() => {
    void enterApp();
    void keptFirstTrip();
  });
  useEffect(() => {
    if (status === 'signedIn') return open();
    void Promise.all([pendingEmail(), onboardingDone()]).then(([email, done]) =>
      setVisitor({ email, done }),
    );
  }, [status]);
  if (status === 'signedIn' || visitor === null) return null;
  if (visitor.email)
    return <Redirect href={{ pathname: '/verify', params: { email: visitor.email } }} />;
  return <Redirect href={visitor.done ? '/sign-in' : '/welcome'} />;
}
