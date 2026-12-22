import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Globetrot for Android and iOS (ADR-0002, ADR-0039). Settings come from EAS environment variables (or a local
 * `.env`): see docs/engineering/mobile.md. The IDs below are permanent once the app is in a store.
 */
const APP_ID = 'br.com.globetrot.app';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Globetrot',
  slug: 'globetrot',
  owner: process.env.EXPO_OWNER || undefined,
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'globetrot',
  userInterfaceStyle: 'automatic',
  runtimeVersion: { policy: 'fingerprint' },
  updates: process.env.EAS_PROJECT_ID
    ? { url: `https://u.expo.dev/${process.env.EAS_PROJECT_ID}` }
    : undefined,
  ios: {
    bundleIdentifier: APP_ID,
    supportsTablet: false,
    infoPlist: {
      CADisableMinimumFrameDurationOnPhone: true,
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: APP_ID,
    adaptiveIcon: {
      backgroundColor: '#1F4FE0',
      foregroundImage: './assets/adaptive-icon.png',
      monochromeImage: './assets/adaptive-icon-monochrome.png',
    },
    permissions: ['POST_NOTIFICATIONS'],
    // Added by the template and by libraries; the app uses none of them (photos come from the system picker), and
    // each one would have to be explained on Google Play.
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
    predictiveBackGestureEnabled: false,
  },
  web: { favicon: './assets/favicon.png', output: 'single' },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-localization',
    'expo-sharing',
    '@react-native-community/datetimepicker',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#FFF5E1',
        image: './assets/splash-icon.png',
        imageWidth: 160,
        dark: { backgroundColor: '#121212', image: './assets/splash-icon-dark.png' },
      },
    ],
    ['expo-notifications', { color: '#D63F24' }],
    '@react-native-google-signin/google-signin',
    '@maplibre/maplibre-react-native',
    [
      // Photos on a stop come from the system photo picker only: no camera or microphone permission.
      'expo-image-picker',
      {
        photosPermission: 'Globetrot opens your photos only when you add one to a stop.',
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: {
    /** The public web origin: the app calls `/api/auth/*` and `/v1/*` there, like the browser (ADR-0039). */
    apiOrigin: process.env.EXPO_PUBLIC_API_ORIGIN || 'https://globetrot.com.br',
    /** RevenueCat's public SDK keys (ADR-0042); purchases stay off without them. Public by design. */
    revenueCatAndroidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY || undefined,
    revenueCatIosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY || undefined,
    /** The Google web client id (the same as the API's GOOGLE_CLIENT_ID): the audience of the app's ID tokens. */
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined,
    /** The Geoapify key for the map tiles in the app (a key of its own: the site's is held to its domain). */
    geoapifyKey: process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY || undefined,
    eas: process.env.EAS_PROJECT_ID ? { projectId: process.env.EAS_PROJECT_ID } : undefined,
  },
});
