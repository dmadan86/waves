import { describe, expect, it } from 'vitest';
import { GlassSurface } from '@/components/home/GlassSurface';
import { text } from './render';

describe('GlassSurface', () => {
  it('preserves its child content', () => {
    expect(
      text(
        <GlassSurface>
          <span>Balance summary</span>
        </GlassSurface>,
      ),
    ).toContain('Balance summary');
  });
});
