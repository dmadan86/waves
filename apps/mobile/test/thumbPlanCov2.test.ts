import { describe, it, expect, vi } from 'vitest';
import {
  planPrefetch,
  planEviction,
  planPrune,
  runBounded,
  thumbId,
} from '@/lib/storage/thumbPlan';
describe('thumbnail planning', () => {
  it('uses bucket and path as identity and prioritizes covers', () => {
    expect(thumbId('group-photos', 'x')).not.toBe(thumbId('receipts', 'x'));
    const refs = [
      { id: 'receipt', priority: 2 },
      { id: 'cover', priority: 0 },
    ].map((x) => ({
      bucket: 'group-photos',
      path: x.id,
      groupId: 'g',
      subjectId: null,
      version: null,
      createdAt: null,
      ...x,
    }));
    expect(planPrefetch(refs as never, new Map(), { capBytes: 100000 }).map((x) => x.path)[0]).toBe(
      'cover',
    );
  });
  it('removes stale groups and runs work with a concurrency bound', async () => {
    expect(planPrune([{ id: 'x', savedAt: 0 }], new Set(['new']), 1000000)).toEqual(['x']);
    const work = vi.fn(async (_x: number) => {});
    await runBounded([1, 2, 3], 2, work);
    expect(work).toHaveBeenCalledTimes(3);
    expect(work.mock.calls.map(([x]) => x).sort()).toEqual([1, 2, 3]);
    expect(planEviction([] as never, 0)).toEqual([]);
  });
});
