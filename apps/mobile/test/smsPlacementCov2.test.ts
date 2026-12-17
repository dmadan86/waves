import { describe, it, expect } from 'vitest';
import { splitPlaceable } from '@/lib/smsPlacement';
describe('SMS placement filtering', () => {
  it('returns placeable rows and excludes unsupported amounts', () => {
    const rows = [
      { dedupeKey: 'a', amount: '100' },
      { dedupeKey: 'b', amount: '0' },
      { dedupeKey: 'c', amount: '1.2' },
    ] as never;
    const result = splitPlaceable(rows);
    expect(result.placeable.map((r: any) => r.dedupeKey)).toEqual(['a']);
    expect(result.unusable).toHaveLength(2);
  });
});
