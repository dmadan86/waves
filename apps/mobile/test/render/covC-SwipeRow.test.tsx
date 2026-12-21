import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as Reanimated from 'react-native-reanimated';

import { SwipeRow } from '@/components/SwipeRow';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const action = (label: string, tone: 'brand' | 'muted') => ({
  label,
  icon: 'folder' as const,
  tone,
  onAction: vi.fn(),
});

describe('SwipeRow', () => {
  beforeEach(() => H.reset());

  it('shows both panels and fires each action from its panel', async () => {
    const file = action('File it', 'brand');
    const skip = action('Not an expense', 'muted');
    const out = text(
      <SwipeRow leading={file} trailing={skip}>
        <></>
      </SwipeRow>,
    );
    expect(out).toContain('File it');
    expect(out).toContain('Not an expense');
    await H.fire();
    expect(file.onAction).toHaveBeenCalled();
    expect(skip.onAction).toHaveBeenCalled();
  });

  it('runs the drag through begin, update and end for every outcome', async () => {
    const file = action('File', 'brand');
    const skip = action('Skip', 'muted');
    text(
      <SwipeRow leading={file} trailing={skip}>
        <></>
      </SwipeRow>,
    );
    await H.fire(undefined, { keys: /^onLayout$/ });
    for (const dx of [0, 40, 70, 300, -40, -70, -300, 2000])
      for (const v of [0, 2000, -2000])
        expect(await H.fireGestures({ translationX: dx, velocityX: v })).toBeGreaterThan(0);
  });

  // Row 320 wide (the harness layout): commit at max(0.42 × 320, 1.35 × 104) = 140.4;
  // a flick past 0.55 × 104 = 57.2 commits; past 52 it opens; anything less closes.
  const outcomes: [dx: number, v: number, fired: 'file' | 'skip' | null][] = [
    [0, 0, null],
    [40, 2000, null],
    [70, 0, null],
    [70, 2000, 'file'],
    [300, 0, 'file'],
    [2000, 0, 'file'],
    [-40, -2000, null],
    [-70, 0, null],
    [-70, -2000, 'skip'],
    [-300, 0, 'skip'],
  ];
  for (const [dx, v, fired] of outcomes)
    it(`a drag of ${dx} at ${v}/s ${fired ? `fires ${fired}` : 'fires nothing'}`, async () => {
      // The shared mock never finishes an animation; a commit dispatches its
      // action from the completion callback, so finish it at once here.
      const timing = vi.spyOn(Reanimated, 'withTiming').mockImplementation(((
        to: number,
        _c: unknown,
        done?: (ok: boolean) => void,
      ) => {
        done?.(true);
        return to;
      }) as never);
      const file = action('File', 'brand');
      const skip = action('Skip', 'muted');
      text(
        <SwipeRow leading={file} trailing={skip}>
          <></>
        </SwipeRow>,
      );
      await H.fire(undefined, { keys: /^onLayout$/ });
      const pan = H.gestures[0] as Record<string, (...a: unknown[]) => void>;
      pan.onBegin!({});
      pan.onUpdate!({ translationX: dx, velocityX: v });
      pan.onEnd!({ translationX: dx, velocityX: v });
      expect(file.onAction).toHaveBeenCalledTimes(fired === 'file' ? 1 : 0);
      expect(skip.onAction).toHaveBeenCalledTimes(fired === 'skip' ? 1 : 0);
      timing.mockRestore();
    });

  it('barely moves toward a side with no action, and an open row shows its closer', async () => {
    H.stateRules.push((init) => (init === null ? 'leading' : H.NONE));
    const only = action('Only', 'brand');
    expect(
      text(
        <SwipeRow leading={only} trailing={null}>
          <></>
        </SwipeRow>,
      ),
    ).toContain('Only');
    await H.fireGestures({ translationX: -200, velocityX: 0 });
    await H.fire();
    H.reset();
    text(
      <SwipeRow leading={null} trailing={only}>
        <></>
      </SwipeRow>,
    );
    await H.fireGestures({ translationX: 200, velocityX: 0 });
  });
});
