/**
 * Native-module stand-ins for the render project. Every package below needs a
 * device (or Metro); here each becomes a plain DOM passthrough so a component
 * tree can be server-rendered and its output inspected.
 */
import { createElement, Fragment, type ReactNode } from 'react';
import { vi } from 'vitest';

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

// A component that renders its children in a div, keeping testID/label visible.
const Box = (p: Record<string, unknown>) =>
  createElement('div', { 'data-testid': p.testID as string | undefined }, p.children as ReactNode);

/**
 * A module stub that answers any named import: PascalCase is a component,
 * SHOUTY_CASE a string constant, anything else an async no-op. `extra` wins.
 */
const allBoxes = (extra: Record<string, unknown> = {}) =>
  new Proxy({ __esModule: true, default: Box, ...extra } as Record<string | symbol, unknown>, {
    has: () => true,
    get: (t, k) => {
      if (k in t) return t[k];
      if (typeof k !== 'string' || k === 'then') return undefined;
      if (/^[A-Z][A-Z0-9_]+$/.test(k)) return k;
      if (/^[A-Z]/.test(k)) return Box;
      return async () => undefined;
    },
  });

/** A function that is also an object: any property/call returns itself. */
const chain: any = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : chain),
  apply: () => chain,
});

const noop = () => undefined;
const router = {
  push: noop,
  replace: noop,
  back: noop,
  navigate: noop,
  setParams: noop,
  canGoBack: () => false,
  dismiss: noop,
  dismissAll: noop,
};

vi.mock('expo-router', () => ({
  useRouter: () => router,
  router,
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  usePathname: () => '/',
  useSegments: () => [],
  useFocusEffect: noop,
  useNavigation: () => ({ ...router, addListener: () => noop, setOptions: noop }),
  Link: (p: Record<string, unknown>) => createElement('a', null, p.children as ReactNode),
  Redirect: () => null,
  Stack: Object.assign(Box, { Screen: Box }),
  Tabs: Object.assign(Box, { Screen: Box }),
  Slot: Box,
}));

vi.mock('react-native-svg', () => allBoxes());
vi.mock('expo-linear-gradient', () => allBoxes());
vi.mock('expo-blur', () => allBoxes());
vi.mock('react-native-qrcode-svg', () => allBoxes());
vi.mock('react-native-qrcode-styled', () => allBoxes());
vi.mock('react-native-maps', () => allBoxes());
vi.mock('react-native-webview', () => allBoxes());
vi.mock('react-native-pager-view', () => allBoxes());
vi.mock('react-native-view-shot', () => allBoxes());
vi.mock('@react-native-community/datetimepicker', () => allBoxes());
vi.mock('react-native-draggable-flatlist', () => allBoxes());
vi.mock('expo-camera', () => allBoxes({ useCameraPermissions: () => [null, noop] }));
vi.mock('expo', () => allBoxes());
vi.mock('expo/fetch', () => allBoxes({ fetch: (...a: Parameters<typeof fetch>) => fetch(...a) }));
vi.mock('expo-status-bar', () => allBoxes());

vi.mock('expo-image', () => ({
  Image: (p: Record<string, unknown>) =>
    createElement('img', { alt: p.accessibilityLabel as string }),
}));

vi.mock('@expo/vector-icons/Ionicons', () => ({
  default: Object.assign(
    (p: Record<string, unknown>) => createElement('i', { 'data-icon': p.name as string }),
    { glyphMap: {} },
  ),
}));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({
  default: (p: Record<string, unknown>) => createElement('i', { 'data-icon': p.name as string }),
}));
vi.mock('@expo/vector-icons/MaterialIcons', () => ({
  default: (p: Record<string, unknown>) => createElement('i', { 'data-icon': p.name as string }),
}));

vi.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: Box,
  GestureDetector: Box,
  Gesture: chain,
  Swipeable: Box,
  ScrollView: Box,
  TouchableOpacity: Box,
  FlatList: Box,
  State: {},
  Directions: {},
}));

const shared = (v: unknown) => ({
  value: v,
  get() {
    return this.value;
  },
  set(n: unknown) {
    this.value = n;
  },
});

vi.mock('react-native-reanimated', async () => {
  const rn = await import('react-native');
  const animated = {
    View: rn.View,
    Text: rn.Text,
    ScrollView: rn.ScrollView,
    Image: rn.Image,
    FlatList: rn.FlatList,
    createAnimatedComponent: (c: unknown) => c,
  };
  const mod: Record<string, unknown> = {
    __esModule: true,
    default: animated,
    ...animated,
    useSharedValue: shared,
    useDerivedValue: (f: () => unknown) => shared(f()),
    useAnimatedStyle: (f: () => unknown) => f(),
    useAnimatedProps: (f: () => unknown) => f(),
    useAnimatedScrollHandler: () => noop,
    useAnimatedRef: () => ({ current: null }),
    useReducedMotion: () => false,
    useAnimatedReaction: noop,
    runOnJS: (f: unknown) => f,
    runOnUI: (f: unknown) => f,
    cancelAnimation: noop,
    interpolate: (v: number, _i: number[], o: number[]) => o[0] ?? v,
    interpolateColor: (_v: number, _i: number[], o: string[]) => o[0],
    withTiming: (v: unknown) => v,
    withSpring: (v: unknown) => v,
    withDelay: (_d: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (...v: unknown[]) => v[v.length - 1],
    withDecay: () => 0,
    Easing: chain,
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    Extrapolate: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
  };
  return new Proxy(mod, {
    has: () => true,
    // FadeIn, SlideInDown, LinearTransition ... are chainable layout animations.
    get: (t, k) =>
      k in t ? t[k as string] : typeof k === 'string' && k !== 'then' ? chain : undefined,
  });
});

vi.mock('expo-haptics', () =>
  allBoxes({
    impactAsync: noop,
    notificationAsync: noop,
    selectionAsync: noop,
    ImpactFeedbackStyle: {},
    NotificationFeedbackType: {},
  }),
);
vi.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
  getRandomBytes: (n: number) => new Uint8Array(n),
  getRandomValues: (a: Uint8Array) => a,
  digestStringAsync: async () => 'digest',
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '1.0.0', extra: {} }, executionEnvironment: 'bare' },
}));
vi.mock('expo-device', () => allBoxes({ isDevice: false, modelName: 'test' }));
vi.mock('expo-network', () =>
  allBoxes({
    getNetworkStateAsync: async () => ({ isConnected: true }),
    useNetworkState: () => ({ isConnected: true }),
    addNetworkStateListener: () => ({ remove: noop }),
  }),
);
vi.mock('expo-secure-store', () =>
  allBoxes({
    getItemAsync: async () => null,
    setItemAsync: async () => undefined,
    deleteItemAsync: async () => undefined,
  }),
);
vi.mock('expo-clipboard', () =>
  allBoxes({ setStringAsync: async () => true, getStringAsync: async () => '' }),
);
vi.mock('expo-sharing', () =>
  allBoxes({ shareAsync: async () => undefined, isAvailableAsync: async () => false }),
);
vi.mock('expo-linking', () =>
  allBoxes({
    openURL: async () => undefined,
    createURL: (p: string) => `waves://${p}`,
    useURL: () => null,
  }),
);
vi.mock('expo-web-browser', () => allBoxes({ openBrowserAsync: async () => undefined }));
vi.mock('expo-notifications', () =>
  allBoxes({
    getPermissionsAsync: async () => ({ status: 'undetermined', granted: false }),
    requestPermissionsAsync: async () => ({ status: 'denied', granted: false }),
  }),
);
vi.mock('expo-file-system', () =>
  allBoxes({
    documentDirectory: 'file:///docs/',
    cacheDirectory: 'file:///cache/',
  }),
);
vi.mock('expo-file-system/legacy', () =>
  allBoxes({
    documentDirectory: 'file:///docs/',
    cacheDirectory: 'file:///cache/',
  }),
);
vi.mock('expo-sqlite', () => allBoxes());
vi.mock('expo-speech-recognition', () =>
  allBoxes({
    useSpeechRecognitionEvent: noop,
    ExpoSpeechRecognitionModule: {},
  }),
);
vi.mock('expo-document-picker', () => allBoxes());
vi.mock('expo-image-picker', () => allBoxes());
vi.mock('expo-contacts', () => allBoxes());
vi.mock('expo-print', () => allBoxes());
vi.mock('expo-local-authentication', () => allBoxes());
vi.mock('expo-screen-orientation', () => allBoxes());
vi.mock('expo-splash-screen', () => allBoxes());
vi.mock('expo-font', () => allBoxes({ useFonts: () => [true, null] }));
vi.mock('expo-auth-session', () => allBoxes());
vi.mock('react-native-purchases', () => ({ default: {} }));
vi.mock('@sentry/react-native', () => ({
  captureException: noop,
  captureMessage: noop,
  addBreadcrumb: noop,
  init: noop,
  wrap: (c: unknown) => c,
}));
vi.mock('@shopify/flash-list', async () => {
  const rn = await import('react-native');
  return { FlashList: rn.FlatList, FlatList: rn.FlatList };
});

export { Fragment };
