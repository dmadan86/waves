import { describe, expect, it } from 'vitest';
import { StatusPill } from '@/components/wealth/parts';
import { text } from './render';

describe('StatusPill', () => {
  it('keeps the supplied status visible for each tone', () => {
    for (const tone of ['positive', 'warning', 'negative', 'neutral'] as const) {
      expect(text(<StatusPill label="Active" tone={tone} />)).toContain('Active');
    }
  });
});
