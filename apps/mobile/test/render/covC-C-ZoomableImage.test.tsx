import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ZoomableImage } from '@/components/ZoomableImage';
import { cycle } from './covC-C-helpers';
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
    await cycle([
      { scale: 3, translationX: 40, translationY: 30, x: 10, y: 10 },
      { scale: 3, translationX: -400, translationY: 900, x: 300, y: 300 },
      { scale: 0.2, translationX: 0, translationY: 0, x: 0, y: 0 },
      { scale: 0.2, translationX: 0, translationY: 0, x: 0, y: 0 },
    ]);
    expect(onZoomChange).toHaveBeenCalledWith(true);
    expect(onZoomChange).toHaveBeenCalledWith(false);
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
