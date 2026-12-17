import { describe, expect, it, vi } from 'vitest';

import { CoverEmojiPicker } from '@/components/CoverEmojiPicker';
import { html } from './render';

describe('CoverEmojiPicker', () => {
  it('shows the selected cover mark in its trigger', () => {
    const out = html(<CoverEmojiPicker value="🏕️" onChange={vi.fn()} compact />);
    expect(out).toContain('Choose an icon');
  });
  it('does not render a trigger in controlled mode', () => {
    const out = html(<CoverEmojiPicker value={null} onChange={vi.fn()} open={false} />);
    expect(out).toBe('');
  });
});
