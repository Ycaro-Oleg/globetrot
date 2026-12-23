/**
 * "Continue with Google" on Android (#237): the native account picker, then the ID token goes to the server
 * (`/api/auth/sign-in/social`). Not on iOS: the App Store asks for Sign in with Apple beside it, which comes with
 * the iOS release. Shown only when the server offers Google and the web client id is set.
 */
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { API_ORIGIN } from './env';

const webClientId = (Constants.expoConfig?.extra as { googleWebClientId?: string } | undefined)
  ?.googleWebClientId;

let configured = false;

/** The server lists the providers it accepts (`GET /v1/auth/providers`). */
export async function googleOffered(): Promise<boolean> {
  if (Platform.OS !== 'android' || !webClientId) return false;
  try {
    const response = await fetch(`${API_ORIGIN}/v1/auth/providers`, { credentials: 'omit' });
    const body = (await response.json()) as { providers?: string[] };
    return (body.providers ?? []).includes('google');
  } catch {
    return false;
  }
}

/** The ID token of the account the person picked, or null when they backed out. */
export async function pickGoogleAccount(): Promise<string | null> {
  if (!webClientId) return null;
  if (!configured) {
    GoogleSignin.configure({ webClientId });
    configured = true;
  }
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // Google remembers the last account and would sign it in again without asking: forgotten first, so the person can
  // always choose another one (it signs nobody out of the phone).
  await GoogleSignin.signOut().catch(() => null);
  const response = await GoogleSignin.signIn();
  return isSuccessResponse(response) ? response.data.idToken : null;
}
