/**
 * Reads the bundled manta model (assets/mascot/manta/ocean-manta.glb) once per app
 * session: the parsed glTF is cached, and every view gets its own clone (own morph weights and
 * position; geometry and materials are shared), so reopening Tell Waves is instant. No network.
 */

import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { InteractionManager } from '@/lib/afterInteractions';

import { traceManta } from './mantaTrace';

let ready = false;
let parsed: Promise<{ scene: { clone: (recursive: boolean) => unknown } }> | null = null;

async function parse(): Promise<{ scene: { clone: (recursive: boolean) => unknown } }> {
  if (typeof TextDecoder === 'undefined') throw new Error('TextDecoder is not available');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const asset = Asset.fromModule(require('../../../assets/mascot/manta/ocean-manta.glb'));
  await asset.downloadAsync();
  traceManta('asset downloaded');
  const uri = asset.localUri ?? asset.uri;
  const bytes = uri.startsWith('file:')
    ? await new File(uri).arrayBuffer()
    : await (await fetch(uri)).arrayBuffer();
  traceManta(`bytes read (${bytes.byteLength})`);
  // three and its loader are pulled in here, off the startup path (the bundler caches them).
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader');
  const gltf = await new Promise<{ scene: { clone: (recursive: boolean) => unknown } }>(
    (resolve, reject) => {
      new GLTFLoader().parse(bytes, '', resolve, reject);
    },
  );
  traceManta('parsed');
  // The Ocean Manta faces +Z; the runner's camera looks from -Z, so turn it to show its face.
  (gltf.scene as { rotation?: { y: number } }).rotation!.y = Math.PI;
  ready = true;
  return gltf;
}

/** Runs `work` once the screen's animations and gestures have settled (the mic is never made to wait for the model). */
function afterInteractions(): Promise<void> {
  return new Promise((resolve) => {
    InteractionManager.runAfterInteractions(() => setTimeout(resolve, 0));
  });
}

/** Warms the cache once Home is interactive: read and parse in the background, three loaded lazily. */
export function warmMantaModel(): void {
  void afterInteractions()
    .then(() => preloadMantaModel())
    .catch(() => undefined);
}

/** Starts reading and parsing now (idempotent); a failure is forgotten so the next call retries. */
export function preloadMantaModel(): Promise<unknown> {
  parsed ??= parse().catch((error) => {
    parsed = null;
    throw error;
  });
  return parsed;
}

/** A fresh scene graph for one view. */
export async function loadMantaModel(): Promise<{ scene: unknown; animations?: unknown[] }> {
  // Not warmed yet: let the screen mount and the mic start before the (JS-thread) parse.
  if (!ready) await afterInteractions();
  const gltf = await preloadMantaModel().then(
    (g) => g as { scene: { clone: (r: boolean) => unknown }; animations?: unknown[] },
  );
  // Clips bind by node name, so they play on the clone too.
  return { scene: gltf.scene.clone(true), animations: gltf.animations };
}
