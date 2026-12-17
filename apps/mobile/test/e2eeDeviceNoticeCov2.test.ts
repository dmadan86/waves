import { describe, it, expect } from 'vitest';
import {
  diffDevices,
  memoryMeta,
  NoticeStore,
  removedDevices,
  markDeviceRevoked,
  isDeviceRevoked,
} from '@/e2ee/deviceNotice';
describe('E2EE device notices', () => {
  const a = { deviceId: 'a', memberId: 'me' },
    b = { deviceId: 'b', memberId: 'peer' },
    c = { deviceId: 'c', memberId: 'peer' };
  it('distinguishes first-seen baseline, additions and removals', () => {
    expect(diffDevices(null, [a, b], 'me')).toEqual([]);
    expect(diffDevices([a, b], [a, c], 'me')).toEqual([c]);
    expect(removedDevices([a, b], [a], 'me')).toEqual([b]);
  });
  it('persists revocation and notice lifecycle', async () => {
    const meta = memoryMeta();
    expect(await isDeviceRevoked(meta, 'x')).toBe(false);
    await markDeviceRevoked(meta, 'x');
    expect(await isDeviceRevoked(meta, 'x')).toBe(true);
    const store = new NoticeStore(meta);
    await store.load();
    await store.add([{ ...c, groupId: 'g' }]);
    expect(store.list('g')).toHaveLength(1);
    await store.dismiss('c');
    expect(store.list()).toHaveLength(0);
  });
});
