import { describe, expect, it } from 'vitest';

import { captureBlockAllowed } from '../src/lib/captureGate';

describe('captureBlockAllowed', () => {
  it('blocks in the store build', () => {
    expect(captureBlockAllowed('app.waves.mobile', false)).toBe(true);
    expect(captureBlockAllowed('app.wavs.mobile', false)).toBe(true);
  });
  it('allows screenshots in preview and debug builds', () => {
    expect(captureBlockAllowed('app.waves.mobile.preview', false)).toBe(false);
    expect(captureBlockAllowed('app.waves.mobile.debug', false)).toBe(false);
  });
  it('allows screenshots in any development bundle', () => {
    expect(captureBlockAllowed('app.waves.mobile', true)).toBe(false);
  });
  it('allows screenshots in a test build (EXPO_PUBLIC_ALLOW_SCREENSHOTS=1)', () => {
    expect(captureBlockAllowed('app.waves.mobile', false, true)).toBe(false);
  });
  it('keeps blocking when the id is unknown', () => {
    expect(captureBlockAllowed(null, false)).toBe(true);
  });
});
