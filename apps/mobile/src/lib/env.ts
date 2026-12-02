import Constants from 'expo-constants';

/** The public web origin the app talks to (ADR-0039): `/api/auth/*` and `/v1/*` are proxied to the API there. */
export const API_ORIGIN: string =
  (Constants.expoConfig?.extra?.apiOrigin as string | undefined) ?? 'https://globetrot.com.br';

/** Pages that stay on the web (opened in the in-app browser). */
export const webPage = (path: string) => `${API_ORIGIN}${path}`;

export const EAS_PROJECT_ID: string | undefined = (
  Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined
)?.projectId;

export const APP_VERSION: string = Constants.expoConfig?.version ?? '0.0.0';
