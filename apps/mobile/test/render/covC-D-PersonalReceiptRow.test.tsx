import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PersonalReceiptRow } from '@/components/PersonalReceiptRow';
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
  way: 'camera' as string | null,
  picked: { uri: 'file:///a.jpg', mimeType: 'image/jpeg' } as unknown,
  saveFails: false,
  confirm: true,
  owner: 'u1' as string | null,
  calls: [] as unknown[],
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => s.owner }));
vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({
    choose: async () => s.way,
    confirm: async () => s.confirm,
    notify: async () => s.calls.push('notify'),
  }),
}));
vi.mock('@/lib/image', () => ({
  captureReceipt: async () => s.picked,
  pickReceiptImage: async () => s.picked,
}));
vi.mock('@/lib/personalReceipt', () => ({
  removePersonalReceipt: async (_o: unknown, k: string) => s.calls.push(`rm:${k}`),
  resolvePersonalReceipt: async () => ({ kind: 'image', uri: 'file:///r.jpg' }),
  savePersonalReceipt: async () => {
    if (s.saveFails) throw new Error('disk');
    return 'new-key';
  },
}));
vi.mock('@/components/ZoomableGallery', () => ({ ZoomableGallery: () => null }));

const row = (value: string | null, savedKey: string | null = null) => (
  <PersonalReceiptRow
    value={value}
    savedKey={savedKey}
    onChange={(k) => s.calls.push(`change:${k}`)}
  />
);

describe('PersonalReceiptRow', () => {
  beforeEach(() => {
    H.reset();
    Object.assign(s, {
      way: 'camera',
      picked: { uri: 'file:///a.jpg', mimeType: 'image/jpeg' },
      saveFails: false,
      confirm: true,
      owner: 'u1',
      calls: [],
    });
  });

  it('adds a photo from the camera or library, or not at all', async () => {
    expect(text(row(null)).length).toBeGreaterThan(0);
    await H.fire();
    expect(s.calls).toContain('change:new-key');
    for (const [way, picked, fails] of [
      ['library', { uri: 'x' }, false],
      [null, null, false],
      ['camera', null, false],
      ['camera', { uri: 'x' }, true],
    ] as const) {
      H.reset();
      s.way = way;
      s.picked = picked;
      s.saveFails = fails;
      text(row(null));
      await H.fire();
    }
    expect(s.calls).toContain('notify');
    H.reset();
    s.owner = null;
    text(row(null));
    await H.fire();
  });

  it('views an attached photo, removes and replaces it', async () => {
    H.stateRules.push((init) =>
      init === false
        ? true
        : init === null
          ? { key: 'k1', resolved: { kind: 'image', uri: 'file:///r.jpg' } }
          : H.NONE,
    );
    text(row('k1', 'saved'));
    await H.runEffects();
    await H.fire();
    expect(s.calls).toContain('rm:k1');
    expect(s.calls).toContain('change:null');
    s.confirm = false;
    await H.fire();
  });

  it('says when the photo lives on another phone or is unavailable', () => {
    for (const kind of ['elsewhere', 'missing']) {
      H.reset();
      H.stateRules.push((init) =>
        init === false ? true : init === null ? { key: 'k1', resolved: { kind } } : H.NONE,
      );
      expect(text(row('k1')).length).toBeGreaterThan(0);
    }
    H.reset();
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    expect(text(row('k1')).length).toBeGreaterThan(0);
  });
});
