import { describe, it, expect, vi } from 'vitest';
import { NoticeStore, memoryMeta } from '@/e2ee/deviceNotice';
describe('notice store loading', () => {
  it('recovers from corrupt persisted data and notifies subscribers', async () => {
    const meta = memoryMeta();
    await meta.set('notices', '{broken');
    const store = new NoticeStore(meta);
    const listener = vi.fn();
    store.subscribe(listener);
    await store.load();
    expect(store.list()).toEqual([]);
    expect(listener).toHaveBeenCalled();
    store.clear();
    expect(store.version).toBe(2);
  });
});
