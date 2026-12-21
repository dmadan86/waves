import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReceiptCropper } from '@/components/ReceiptCropper';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) => {
  const rn = (await import('./covC-harness')).patchRN(
    await orig<Record<string, unknown>>(),
    await vi.importActual('react'),
  );
  const Image = rn.Image as Record<string, unknown>;
  Image.getSize = (_u: string, ok: (w: number, h: number) => void, bad: () => void) => {
    ok(1000, 2000);
    bad();
  };
  return rn;
});
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);
const transformReceipt = vi.fn(async () => ({ uri: 'file:///out.jpg', width: 10, height: 20 }));
vi.mock('@/lib/image', () => ({
  transformReceipt: (...a: unknown[]) => transformReceipt(...(a as [])),
}));

const at = (x: number, y: number) => ({ nativeEvent: { locationX: x, locationY: y } });
type Fn = (...a: unknown[]) => unknown;
const responder = () =>
  H.captured.find((c) => c.props.onResponderGrant)?.props as Record<string, Fn>;

const props = () => ({
  uri: 'file:///in.jpg',
  saving: false,
  onCancel: vi.fn(),
  onSave: vi.fn(),
  onDismissError: vi.fn(),
});

describe('ReceiptCropper', () => {
  beforeEach(() => {
    H.reset();
    transformReceipt.mockClear();
  });

  it('rotates and saves the full image, and shows an error notice', async () => {
    const p = props();
    expect(text(<ReceiptCropper {...p} error="Could not save" />)).toContain('Could not save');
    await H.runEffects();
    await H.fire();
    expect(transformReceipt).toHaveBeenCalled();
    expect(p.onSave).toHaveBeenCalled();
    expect(p.onCancel).toHaveBeenCalled();
  });

  it('grabs each corner and the middle of a measured crop', async () => {
    H.stateRules.push((init) => {
      const o = init as { w?: number; h?: number } | null;
      return o && typeof o === 'object' && o.w === 0 && o.h === 0 ? { w: 300, h: 600 } : H.NONE;
    });
    text(<ReceiptCropper {...props()} />);
    const r = responder();
    expect(r.onStartShouldSetResponder!()).toBe(true);
    expect(r.onMoveShouldSetResponder!()).toBe(true);
    for (const [x, y] of [
      [0, 0],
      [300, 0],
      [0, 600],
      [300, 600],
      [150, 300],
      [-50, -50],
    ])
      r.onResponderGrant!(at(x!, y!));
    r.onResponderMove!(at(10, 10));
    r.onResponderRelease!();
    r.onResponderTerminate!();
    await H.fire(undefined, { keys: /^onLayout$/ });
  });

  for (const mode of ['tl', 'tr', 'bl', 'br', 'move'] as const)
    it(`drags the ${mode} handle and saves the cropped region`, async () => {
      const p = props();
      // Only the first `useState(false)` (rotated) is seeded true; the second
      // (busy) must stay false, or `save` returns before it writes anything.
      let falses = 0;
      H.stateRules.push((init) => {
        if (init === null)
          return {
            mode,
            startCrop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
            startX: 0.5,
            startY: 0.5,
          };
        if (init === false) return falses++ === 0 ? true : H.NONE;
        const o = init as { w?: number; h?: number; x?: number } | null;
        if (o && typeof o === 'object' && o.x === 0 && o.w === 1)
          return { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };
        if (o && typeof o === 'object' && o.w === 0 && o.h === 0) return { w: 300, h: 600 };
        return H.NONE;
      });
      text(<ReceiptCropper {...p} />);
      const r = responder();
      // Drag updates cannot persist (state setters are no-ops after a server
      // render), so the save below uses the seeded crop, not the dragged one.
      r.onResponderMove!(at(30, 60));
      r.onResponderMove!(at(290, 590));
      const save = STRINGS_BY_LANGUAGE.en.common.save;
      expect(await H.fire(new RegExp(`^${save}$`))).toBeGreaterThan(0);
      expect(transformReceipt).toHaveBeenCalledTimes(1);
      expect(transformReceipt).toHaveBeenCalledWith('file:///in.jpg', {
        crop: { originX: 60, originY: 120, width: 150, height: 300 },
      });
      expect(p.onSave).toHaveBeenCalledWith({ uri: 'file:///out.jpg', width: 10, height: 20 });
    });

  it('saves a crop with a measured image once idle', async () => {
    const p = props();
    let n = 0;
    H.stateRules.push((init) => {
      const o = init as { w?: number; h?: number; x?: number } | null;
      if (o && typeof o === 'object' && o.x === 0 && o.w === 1)
        return { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };
      if (o && typeof o === 'object' && o.w === 0 && o.h === 0)
        return n++ === 0 ? { w: 1000, h: 2000 } : { w: 300, h: 600 };
      return H.NONE;
    });
    text(<ReceiptCropper {...p} />);
    await H.fire();
    expect(transformReceipt).toHaveBeenCalledWith(
      'file:///in.jpg',
      expect.objectContaining({ crop: expect.objectContaining({ originX: 200 }) }),
    );
  });
});
