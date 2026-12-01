/**
 * Reads the App Clip handoff hint from the WavesShare native module (iOS only).
 * Kept out of modules/waves-share/index.ts so the Android native fingerprint
 * does not change for an iOS-only feature.
 */
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

interface ClipHandoffNative {
  getClipHandoff?: () => Promise<string | null>;
  clearClipHandoff?: () => Promise<void>;
}

function load(): ClipHandoffNative | null {
  if (Platform.OS !== 'ios') return null;
  return requireOptionalNativeModule<ClipHandoffNative>('WavesShare');
}

/** The raw App Clip handoff hint, or null. Parse it with `parseClipHandoff`. */
export async function getClipHandoff(): Promise<string | null> {
  try {
    return (await load()?.getClipHandoff?.()) ?? null;
  } catch {
    return null;
  }
}

/** Forget the hint once the app has routed it. */
export async function clearClipHandoff(): Promise<void> {
  try {
    await load()?.clearClipHandoff?.();
  } catch {
    // Best effort: the hint expires on its own.
  }
}
