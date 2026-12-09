import { useEffect } from 'react';

import { captureBlockAllowed } from './captureGate';

/** This binary's application id, or null when expo-application is absent. */
function applicationId(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const app = require('expo-application') as { applicationId?: string | null };
    return app.applicationId ?? null;
  } catch {
    return null;
  }
}

type CaptureModule = {
  preventScreenCaptureAsync: (key?: string) => Promise<void>;
  allowScreenCaptureAsync: (key?: string) => Promise<void>;
};

/**
 * Block screenshots and recordings while the calling screen is mounted (and `on`).
 *
 * Reached through a guarded `require`, not an import: expo-screen-capture is
 * native, and a JS bundle that touches it on a build made before it was added
 * (an OTA update, an old dev client) would crash at launch. Without the module
 * this does nothing.
 *
 * Preview, debug and development builds never block: see `captureGate`.
 */
export function usePreventCapture(key: string, on = true): void {
  useEffect(() => {
    if (!on) return;
    if (!captureBlockAllowed(applicationId(), __DEV__)) return;
    let mod: CaptureModule | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('expo-screen-capture') as CaptureModule;
    } catch {
      return;
    }
    void mod.preventScreenCaptureAsync(key).catch(() => {});
    return () => {
      void mod.allowScreenCaptureAsync(key).catch(() => {});
    };
  }, [key, on]);
}
