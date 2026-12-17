import { describe, expect, it } from 'vitest';
import {
  collapseProgress,
  foldOpacity,
  heroFrame,
  snapOffset,
} from '@/components/standard/collapseMath';

describe('CollapsingHero motion helpers', () => {
  it('maps scroll progress to a stable frame and snap point', () => {
    expect(collapseProgress(50, 100)).toBe(0.5);
    expect(heroFrame(0.5, 300, 80)).toEqual({ height: 300, translateY: -110 });
    expect(foldOpacity(0)).toEqual({ full: 1, slim: 0 });
    expect(snapOffset(60, 100)).toBe(100);
  });
});
