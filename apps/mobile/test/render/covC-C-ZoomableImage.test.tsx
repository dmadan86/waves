import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ZoomableImage } from '@/components/ZoomableImage';
import { cycle, gestureState } from './covC-C-helpers';
import * as H from './covC-harness';
import { html } from './render';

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

describe('ZoomableImage', () => {
  beforeEach(() => H.reset());

  it('pinches, pans and double-taps in and back out, reporting each crossing', async () => {
    const onZoomChange = vi.fn();
    const out = html(
      <ZoomableImage uri="https://x/r.jpg" preview="p" onZoomChange={onZoomChange} />,
    );
    expect(out).toContain('img');
    await H.runEffects();
    // The URI effect reports "fit" on its own; only gesture reports count below.
    expect(onZoomChange).toHaveBeenLastCalledWith(false);
    onZoomChange.mockClear();

    // Recorded in build order: Pinch, Pan, then the double Tap.
    const [pinch, pan, tap] = H.gestures as Record<string, (...a: unknown[]) => void>[];
    const calls = () => onZoomChange.mock.calls.map((c) => c[0]);
    const ev = (e: Record<string, number>) => ({ translationX: 0, translationY: 0, ...e });

    pinch!.onUpdate!(ev({ scale: 3 }));
    pinch!.onEnd!();
    expect(calls()).toEqual([true]);

    // A pan while zoomed moves the image and never reports a crossing.
    pan!.onTouchesMove!({}, gestureState());
    pan!.onUpdate!(ev({ translationX: 40, translationY: 30 }));
    pan!.onEnd!();
    expect(calls()).toEqual([true]);

    pinch!.onUpdate!(ev({ scale: 0.2 }));
    pinch!.onEnd!();
    expect(calls()).toEqual([true, false]);

    tap!.onEnd!({ x: 10, y: 10 });
    expect(calls()).toEqual([true, false, true]);
    tap!.onEnd!({ x: 10, y: 10 });
    expect(calls()).toEqual([true, false, true, false]);

    // The full life cycle of every gesture still runs without a device.
    await cycle([
      { scale: 3, translationX: -400, translationY: 900, x: 300, y: 300 },
      { scale: 0.2, translationX: 0, translationY: 0, x: 0, y: 0 },
    ]);
  });

  it('sizes itself to the fit rectangle under markup', async () => {
    const out = html(
      <ZoomableImage uri="https://x/r.jpg" annotations={{ strokes: [], texts: [] } as never} />,
    );
    expect(out).toContain('img');
    await H.runEffects();
    await cycle([{ scale: 2, translationX: 5, translationY: 5, x: 1, y: 1 }]);
  });
});
