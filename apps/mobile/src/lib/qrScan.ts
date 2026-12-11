/**
 * The invite-QR scanner, kept behind a runtime check.
 *
 * `expo-camera` is a native module. On a JS-only reload of an older dev-client
 * — one built before the module was installed — importing its `CameraView`
 * eagerly would reach for a native view that is not there. So nothing here
 * imports `expo-camera`; callers ask `cameraAvailable()` first and only mount
 * the camera leaf when the answer is yes, showing a "rebuild the app" notice
 * otherwise. Same discipline the document scanner uses (see `scanner.ts`).
 */

import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** Whether this binary actually contains the camera module. False on web, and
 *  on any dev-client built before `expo-camera` was added. */
export function cameraAvailable(): boolean {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  return requireOptionalNativeModule('ExpoCamera') != null;
}

/**
 * Re-exported, not redefined. The parser moved to `lib/inviteLink` so
 * `app/+native-intent.ts` can read an incoming App Link without importing this
 * file's native camera check; every existing caller keeps importing it from
 * here.
 */
export { tokenFromScan } from '@/lib/inviteLink';

/**
 * Android: the QR model lives in Play services (see
 * `plugins/withUnbundledBarcodeScanner.js`) and is normally fetched at install.
 * If it is not there yet this asks Play to download it, so the camera is only
 * mounted once it can read. Everywhere else, and on a build without the native
 * piece, it is ready at once.
 */
export type BarcodeModelState = 'checking' | 'ready' | 'failed';

const MODEL_TIMEOUT_MS = 30000;

interface NativeBarcodeModel {
  ensureBarcodeModel(): Promise<'ready' | 'unavailable'>;
}

export function useBarcodeModel(): { state: BarcodeModelState; retry: () => void } {
  const native =
    Platform.OS === 'android'
      ? requireOptionalNativeModule<NativeBarcodeModel>('WavesStoreUpdate')
      : null;
  const [state, setState] = useState<BarcodeModelState>(
    native?.ensureBarcodeModel ? 'checking' : 'ready',
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!native?.ensureBarcodeModel) return;
    let live = true;
    const timer = setTimeout(() => live && setState('failed'), MODEL_TIMEOUT_MS);
    native
      .ensureBarcodeModel()
      .then((r) => live && setState(r === 'ready' ? 'ready' : 'failed'))
      .catch(() => live && setState('failed'))
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [native, attempt]);
  return {
    state,
    retry: () => {
      setState('checking');
      setAttempt((n) => n + 1);
    },
  };
}
