import { describe, expect, it, vi } from 'vitest';

import { MantaArt } from '@/components/companion/MantaArt';
import { html } from './render';

const reduce = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => reduce.on }));

const MOODS = ['idle', 'listening', 'processing', 'clarify', 'success', 'error'] as const;

describe('MantaArt', () => {
  for (const on of [false, true]) {
    for (const mood of MOODS) {
      it(`mounts in ${mood}${on ? ' with reduced motion' : ''}`, () => {
        reduce.on = on;
        const out = html(<MantaArt mood={mood} width={160} />);
        expect(out.length).toBeGreaterThan(0);
        // The test renderer draws SVG parts as plain boxes: every part of the artwork mounts.
        expect((out.match(/<div/g) ?? []).length).toBeGreaterThan(20);
      });
    }
  }
});
