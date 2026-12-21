import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ScannerCamera from '@/components/ScannerCamera';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const s = vi.hoisted(() => ({
  permission: null as null | { granted: boolean; canAskAgain: boolean },
  model: 'ready' as 'checking' | 'ready' | 'failed',
  outcome: { kind: 'token', token: 'tok' } as Record<string, string>,
  cameraProps: [] as Record<string, unknown>[],
}));
vi.mock('expo-camera', async () => {
  const React = await vi.importActual<typeof import('react')>('react');
  return {
    useCameraPermissions: () => [s.permission, async () => ({ granted: true })],
    CameraView: (p: Record<string, unknown>) => {
      s.cameraProps.push(p);
      return React.createElement('div', null, 'viewfinder');
    },
  };
});
vi.mock('@/lib/qrScan', () => ({
  tokenFromScan: (d: string) => (d.startsWith('waves:') ? d.slice(6) : null),
  useBarcodeModel: () => ({ state: s.model, retry: vi.fn() }),
}));
vi.mock('@/lib/qrPhoto', () => ({
  devicePhotoQrDeps: {},
  readInviteFromPhoto: async () => s.outcome,
}));

const realTimeout = globalThis.setTimeout;
const props = () => ({ onToken: vi.fn(), onClose: vi.fn(), onPasteLink: vi.fn() });

describe('ScannerCamera', () => {
  beforeEach(() => {
    H.reset();
    s.cameraProps.length = 0;
    s.model = 'ready';
    // The found / invalid holds (420ms, 4s) run at once.
    globalThis.setTimeout = ((fn: () => void, ms?: number) =>
      (ms ?? 0) >= 400 ? (fn(), 0) : realTimeout(fn, ms)) as typeof setTimeout;
  });
  afterEach(() => {
    globalThis.setTimeout = realTimeout;
  });

  it('waits for the permission answer, then asks for the camera', async () => {
    s.permission = null;
    text(<ScannerCamera {...props()} />);
    s.permission = { granted: false, canAskAgain: true };
    const p = props();
    text(<ScannerCamera {...p} />);
    s.outcome = { kind: 'invalid' };
    await H.fire();
    expect(p.onPasteLink).toHaveBeenCalled();
  });

  it('explains a refused camera and the model states, picking photos from each', async () => {
    s.permission = { granted: false, canAskAgain: false };
    s.outcome = { kind: 'no-qr' };
    const p = props();
    text(<ScannerCamera {...p} />);
    await H.fire();
    s.permission = { granted: true, canAskAgain: true };
    for (const m of ['checking', 'failed'] as const) {
      H.reset();
      s.model = m;
      text(<ScannerCamera {...p} />);
      s.outcome = { kind: 'cancelled' };
      await H.fire();
    }
    H.reset();
    s.model = 'ready';
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    text(<ScannerCamera {...p} />);
    await H.fire();
  });

  it('reads codes from the viewfinder: a stranger’s, then ours', async () => {
    s.permission = { granted: true, canAskAgain: true };
    const p = props();
    expect(text(<ScannerCamera {...p} />)).toContain('viewfinder');
    const cam = s.cameraProps[0]!;
    (cam.onBarcodeScanned as (e: { data: string }) => void)({ data: 'https://other' });
    (cam.onBarcodeScanned as (e: { data: string }) => void)({ data: 'https://other2' });
    (cam.onMountError as () => void)();
    (cam.onBarcodeScanned as (e: { data: string }) => void)({ data: 'waves:abc' });
    expect(p.onToken).toHaveBeenCalledWith('abc');
    (cam.onBarcodeScanned as (e: { data: string }) => void)({ data: 'waves:again' });
    await H.runEffects();
    s.outcome = { kind: 'token', token: 'photo' };
    await H.fire();
  });

  it('shows found, invalid and no-qr readings, and ignores scans while paused', async () => {
    s.permission = { granted: true, canAskAgain: true };
    for (const r of ['found', 'invalid', 'no-qr']) {
      H.reset();
      H.stateRules.push((init) => (init === 'idle' ? r : H.NONE));
      text(<ScannerCamera {...props()} />);
    }
    H.reset();
    s.cameraProps.length = 0;
    const p = props();
    text(<ScannerCamera {...p} paused />);
    (s.cameraProps[0]!.onBarcodeScanned as (e: { data: string }) => void)({ data: 'waves:x' });
    await H.fire();
    expect(p.onToken).not.toHaveBeenCalled();
  });
});
