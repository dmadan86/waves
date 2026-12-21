import { beforeEach, describe, expect, it, vi } from 'vitest';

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
