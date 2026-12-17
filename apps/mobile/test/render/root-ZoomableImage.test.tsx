import { describe, expect, it } from 'vitest';

import { ZoomableImage } from '@/components/ZoomableImage';
import { html } from './render';

describe('ZoomableImage', () => {
  it('renders the supplied image and placeholder alt state', () => {
    const out = html(
      <ZoomableImage uri="https://example.test/receipt.jpg" preview="data:image/png;base64,AA==" />,
    );
    expect(out).toContain('<img');
  });
});
