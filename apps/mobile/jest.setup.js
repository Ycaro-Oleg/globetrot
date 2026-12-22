jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-secure-store', () => {
  const store = new Map();
  return {
    getItemAsync: jest.fn(async (key) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key, value) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key) => void store.delete(key)),
  };
});
// A small stand-in for Reanimated: layout animations and shared values render their end state.
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const chain = () => {
    const builder = {};
    for (const name of ['delay', 'duration', 'easing', 'springify', 'withInitialValues'])
      builder[name] = () => builder;
    return builder;
  };
  const Animated = { View, createAnimatedComponent: (component) => component };
  class Keyframe {
    delay() {
      return this;
    }
    duration() {
      return this;
    }
  }
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    Keyframe,
    FadeIn: chain(),
    FadeInDown: chain(),
    FadeOut: chain(),
    SlideInDown: chain(),
    useReducedMotion: () => false,
    useSharedValue: (value) => ({ get: () => value, set: () => {}, value }),
    useAnimatedStyle: (fn) => fn(),
    useAnimatedProps: (fn) => fn(),
    withDelay: (_ms, value) => value,
    withTiming: (value) => value,
    withSpring: (value) => value,
    useAnimatedRef: () => require('react').useRef(null),
    useAnimatedScrollHandler: () => () => {},
    scrollTo: () => {},
    Easing: { bezier: () => (t) => t },
    cubicBezier: () => 'ease-out',
  };
});
// Navigation: a screen under test only needs to know that it asked. Tests that check it mock it themselves.
jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
    dismissAll: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(() => true),
    canDismiss: jest.fn(() => true),
    setParams: jest.fn(),
  },
  useLocalSearchParams: () => ({}),
  useIsFocused: jest.fn(() => true),
  useSegments: jest.fn(() => []),
  useFocusEffect: (effect) => require('react').useEffect(effect, [effect]),
  Redirect: () => null,
  Link: ({ children }) => children ?? null,
  Stack: Object.assign(({ children }) => children ?? null, { Screen: () => null }),
}));
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(),
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(),
    signOut: jest.fn(async () => null),
  },
  isSuccessResponse: (r) => r?.type === 'success',
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = require('react-native');
  const Pass = ({ children }) => children ?? null;
  return { Map: View, Camera: () => null, GeoJSONSource: Pass, Layer: () => null, Marker: Pass };
});
jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {
    configure: jest.fn(),
    logIn: jest.fn(),
    logOut: jest.fn(async () => ({})),
    getOfferings: jest.fn(async () => ({ current: null })),
    getProducts: jest.fn(async () => []),
    purchasePackage: jest.fn(),
    purchaseStoreProduct: jest.fn(),
    restorePurchases: jest.fn(),
    showManageSubscriptions: jest.fn(),
    getCustomerInfo: jest.fn(async () => ({ activeSubscriptions: [] })),
    PRODUCT_CATEGORY: { NON_SUBSCRIPTION: 'NON_SUBSCRIPTION' },
    PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: '1' },
  },
}));

// Photos: the picker returns one photo, the manipulator re-encodes it, the upload answers 201 with a media id.
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///picked.jpg', width: 4000, height: 3000 }],
  })),
}));
jest.mock('expo-image-manipulator', () => {
  const context = {
    resize: jest.fn(),
    renderAsync: jest.fn(async () => ({
      saveAsync: jest.fn(async () => ({ uri: 'file:///small.jpg', width: 2048, height: 1536 })),
    })),
  };
  return { ImageManipulator: { manipulate: jest.fn(() => context) }, SaveFormat: { JPEG: 'jpeg' } };
});
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({
    upload: jest.fn(async () => ({
      status: 201,
      body: JSON.stringify({
        id: 'b3b0c2a4-0000-4000-8000-000000000001',
        width: 2048,
        height: 1536,
      }),
      headers: {},
    })),
  })),
  Paths: { document: { uri: 'file:///doc/' }, cache: { uri: 'file:///cache/' } },
  Directory: jest.fn(),
}));

// The bottom sheet: gestures and the UI thread do nothing here, and the phone has no notch.
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn, ...args) => fn(...args) }));
jest.mock('react-native-gesture-handler', () => {
  const { View } = require('react-native');
  const gesture = new Proxy({}, { get: () => () => gesture });
  return {
    Gesture: { Pan: () => gesture, Native: () => gesture },
    GestureDetector: ({ children }) => children,
    GestureHandlerRootView: View,
  };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
