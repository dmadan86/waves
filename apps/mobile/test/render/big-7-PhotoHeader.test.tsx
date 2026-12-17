import { describe, expect, it } from 'vitest';
import { PhotoHeader } from '@/components/standard/PhotoHeader';
import { html } from './render';

describe('PhotoHeader', () => {
  it('shows the title, subtitle and identity content', () => {
    const out = html(
      <PhotoHeader title="Trip home" subtitle="Osaka · 4 people" onBack={() => {}}>
        <span>May 12</span>
      </PhotoHeader>,
    );
    expect(out).toContain('Trip home');
    expect(out).toContain('Osaka · 4 people');
    expect(out).toContain('May 12');
  });
});
