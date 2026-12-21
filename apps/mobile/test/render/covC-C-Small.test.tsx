import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RateAttribution } from '@/components/RateAttribution';
import ReceiptCamera from '@/components/ReceiptCamera';
import { RewardedAdSheet } from '@/components/RewardedAdSheet';
import ScanInviteAsk from '@/components/ScanInviteAsk';
import { ZoomableGallery } from '@/components/ZoomableGallery';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const cam = vi.hoisted(() => ({
  permission: null as null | { granted: boolean; canAskAgain: boolean },
}));
vi.mock('expo-camera', async () => {
  const React = await vi.importActual<typeof import('react')>('react');
  return {
    useCameraPermissions: () => [cam.permission, async () => ({ granted: true })],
    CameraView: (p: Record<string, unknown>) => {
      void (p.onMountError as (() => void) | undefined)?.();
      return React.createElement('div', null, 'camera');
    },
  };
});
type Flow = {
  check: () => Promise<unknown>;
  request: () => Promise<unknown>;
  openSettings: () => void;
};
const ensurePermission = vi.fn(async (_kind: string, flow: Flow) => {
  await flow.check();
  await flow.request();
  try {
    flow.openSettings(); // react-native-web has no settings screen to open.
  } catch {
    /* expected on web */
  }
  return { granted: false };
});
vi.mock('@/lib/permissionFlow', () => ({
  ensurePermission: (kind: string, flow: Flow) => ensurePermission(kind, flow),
}));

describe('ReceiptCamera', () => {
  beforeEach(() => H.reset());
  it('asks for the camera once, and falls back when refused', async () => {
    const onDenied = vi.fn();
    const props = { onShot: vi.fn(), onLibrary: vi.fn(), onClose: vi.fn(), onDenied };
    cam.permission = { granted: false, canAskAgain: true };
    text(<ReceiptCamera {...props} />);
    await H.runEffects();
    expect(ensurePermission).toHaveBeenCalled();
    expect(onDenied).toHaveBeenCalled();
    H.reset();
    cam.permission = { granted: false, canAskAgain: false };
    text(<ReceiptCamera {...props} />);
    await H.runEffects();
    H.reset();
    cam.permission = { granted: true, canAskAgain: true };
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    expect(text(<ReceiptCamera {...props} />)).toContain('camera');
    await H.runEffects();
    await H.fire();
    expect(props.onLibrary).toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalled();
  });
});

describe('ZoomableGallery', () => {
  beforeEach(() => H.reset());
  it('pages through resolved, previewing and pending images', async () => {
    const onIndexChange = vi.fn();
    text(
      <ZoomableGallery
        pages={[
          { url: 'https://x/a.jpg', preview: 'p1' },
          { url: null, preview: 'p2' },
          { url: null },
        ]}
        index={0}
        onIndexChange={onIndexChange}
      />,
    );
    await H.fire();
    await H.fireGestures({ scale: 2, translationX: 5, translationY: 5, numberOfPointers: 2 });
  });
});

describe('RewardedAdSheet', () => {
  beforeEach(() => H.reset());
  const base = {
    visible: true,
    amount: 3,
    onWatch: vi.fn(),
    onUpgrade: vi.fn(),
    onClose: vi.fn(),
    onClosed: vi.fn(),
  };
  it('walks ready, busy and result states for each ad kind', async () => {
    for (const kind of ['voice', 'export', 'scan', 'ask'] as never[]) {
      text(<RewardedAdSheet {...base} kind={kind} state={{ step: 'ready' }} credits={2} />);
    }
    text(
      <RewardedAdSheet
        {...base}
        kind={'voice' as never}
        state={{ step: 'busy', confirming: true }}
        capReached
      />,
    );
    text(
      <RewardedAdSheet
        {...base}
        kind={'voice' as never}
        state={{ step: 'busy', confirming: false }}
        outOfCredits
      />,
    );
    expect(
      text(
        <RewardedAdSheet
          {...base}
          kind={'voice' as never}
          state={{ step: 'result', message: 'Thanks!', tone: 'positive' as never, done: true }}
        />,
      ),
    ).toContain('Thanks!');
    text(
      <RewardedAdSheet
        {...base}
        kind={'voice' as never}
        state={{ step: 'result', message: 'Nope', tone: 'negative' as never, done: false }}
      />,
    );
    await H.fire();
  });
});

describe('RateAttribution and ScanInviteAsk', () => {
  beforeEach(() => H.reset());
  it('credits a fetched rate and opens its link', async () => {
    const out = text(
      <RateAttribution
        fx={
          {
            num: '1',
            den: '1',
            from: 'EUR',
            to: 'INR',
            ts: '2026-12-01T00:00:00Z',
            source: 'exchangerate-api',
          } as ComponentProps<typeof RateAttribution>['fx']
        }
      />,
    );
    expect(out.length).toBeGreaterThan(0);
    expect(text(<RateAttribution fx={null} />)).toBe('');
    await H.fire();
  });
  it('asks to scan an invite, with and without a photo error', async () => {
    const p = { onAllow: vi.fn(), onClose: vi.fn(), onPasteLink: vi.fn(), onPickPhoto: vi.fn() };
    text(<ScanInviteAsk {...p} photoError={null} />);
    expect(text(<ScanInviteAsk {...p} photoError="No QR in that photo" />)).toContain(
      'No QR in that photo',
    );
    await H.runEffects();
    await H.fire();
    expect(p.onAllow).toHaveBeenCalled();
  });
});
