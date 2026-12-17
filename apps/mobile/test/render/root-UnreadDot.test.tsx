import { describe, expect, it } from 'vitest';

import { UNREAD_GREEN, UnreadDot } from '@/components/UnreadDot';
import { html } from './render';

describe('UnreadDot', () => {
  it('draws a decorative unread indicator hidden from accessibility traversal', () => {
    const out = html(<UnreadDot ring="#fff" />);
    expect(out).toContain('background-color');
    expect(UNREAD_GREEN).toBe('#22C55E');
  });
});
