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
    useReducedMotion: () => false,
    useSharedValue: (value) => ({ get: () => value, set: () => {}, value }),
    useAnimatedStyle: (fn) => fn(),
    useAnimatedProps: (fn) => fn(),
    withDelay: (_ms, value) => value,
    withTiming: (value) => value,
    Easing: { bezier: () => (t) => t },
    cubicBezier: () => 'ease-out',
  };
});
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
    PRODUCT_CATEGORY: { NON_SUBSCRIPTION: 'NON_SUBSCRIPTION' },
    PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: '1' },
  },
}));
