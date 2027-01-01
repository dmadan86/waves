/**
 * The native listener (`modules/waves-listen`), resolved optionally: iOS, the web
 * and a build made before it existed read null and never throw at import time.
 */

import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export interface ListenModule {
  isSupported(): boolean;
  unpack(from: string, to: string, sha256: string): Promise<boolean>;
  load(pack: string, vad: string): Promise<boolean>;
  start(lang: string, hints: string[]): Promise<boolean>;
  push(pcm: Uint8Array): Promise<string | null>;
  finish(): Promise<string | null>;
  unload(): Promise<boolean>;
}

const native =
  Platform.OS === 'android' ? requireOptionalNativeModule<ListenModule>('WavesListen') : null;

export function listenModule(): ListenModule | null {
  return native;
}
