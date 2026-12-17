import { describe, it, expect } from 'vitest';
import { thumbId } from '@/lib/storage/thumbPlan';
describe('thumbnail ids', () => {
  it('separates equal paths across buckets', () => {
    expect(thumbId('receipts', 'a')).not.toBe(thumbId('avatars', 'a'));
  });
});
