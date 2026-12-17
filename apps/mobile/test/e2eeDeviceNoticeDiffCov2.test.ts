import { describe, it, expect } from 'vitest';
import { diffDevices, removedDevices } from '@/e2ee/deviceNotice';
describe('device diff ownership filtering', () => {
  it('does not announce own new devices or removed own devices', () => {
    const mine = { deviceId: 'mine', memberId: 'me' };
    expect(diffDevices([], [mine], 'me')).toEqual([]);
    expect(removedDevices([mine], [], 'me')).toEqual([]);
  });
});
