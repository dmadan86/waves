import { describe, expect, it } from 'vitest';
import { HERO_FADE_FROM, scrimColorsFor } from '@/components/home/HomeHeroBackground';

describe('HomeHeroBackground helpers', () => {
  it('returns a three-stop scrim and the configured fade threshold', () => {
    expect(scrimColorsFor('friends' as never)).toHaveLength(3);
    expect(HERO_FADE_FROM).toBeGreaterThan(0);
    expect(HERO_FADE_FROM).toBeLessThan(1);
  });
});
