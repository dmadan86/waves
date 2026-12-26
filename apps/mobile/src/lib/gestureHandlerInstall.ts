import { TurboModuleRegistry } from 'react-native';

// Gesture handler's native module must exist before GestureHandlerRootView mounts: creating it sets
// globalThis._RNGH_MODULE_ID, which the root view passes to native. Inline requires (metro.config.js)
// otherwise defer the library's own getEnforcing until after the first frame, and the root view
// crashes at launch with "non-existent registry". Imported bare from the root layout, so it stays eager.
TurboModuleRegistry.get('RNGestureHandlerModule');
