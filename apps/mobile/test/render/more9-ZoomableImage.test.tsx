import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => true }));
import { ZoomableImage } from '@/components/ZoomableImage';
import { html } from './render';

describe('ZoomableImage', () => {
  it('renders a preview-backed image and accepts markup', () => {
    const out = html(<ZoomableImage uri="https://example.test/receipt.jpg" preview="data:image/jpeg;base64,AA==" onZoomChange={() => {}} annotations={{ strokes: [], texts: [] } as never} />);
    expect(out).toContain('img');
  });
});
