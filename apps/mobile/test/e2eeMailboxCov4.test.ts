import { describe, expect, it, vi } from 'vitest';
import { FakeServer, phone } from './e2eeFake';

vi.mock('expo-secure-store', () => ({}));
vi.mock('expo-crypto', () => ({}));

describe('mailbox sync guard and delivery', () => {
  it('stops quietly when the session is stale or device is revoked', async () => {
    const server = new FakeServer();
    server.groups.set('g', [{ memberId: 'm', profileId: 'p' }]);
    const p = phone(server, 'p', 'm', 12, undefined, ['g']);
    await p.deviceId();
    p.endSession();
    await expect(p.mailbox.sync()).resolves.toBe(0);
    p.startSession();
    p.setDeviceStatus(false);
    await expect(p.mailbox.sync()).resolves.toBe(0);
  });

  it('delivers a sealed record to the recipient and treats a second fetch as empty', async () => {
    const server = new FakeServer();
    server.groups.set('g', [
      { memberId: 'a', profileId: 'pa' },
      { memberId: 'b', profileId: 'pb' },
    ]);
    const a = phone(server, 'pa', 'a', 13, undefined, ['g']);
    const b = phone(server, 'pb', 'b', 14, a.clock, ['g']);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set('g', 'property-1', 'property', { name: 'Flat', currency: 'INR' });
    await a.mailbox.flushOutbox();
    expect(server.mailbox.length).toBeGreaterThan(0);
    expect(await b.mailbox.sync()).toBeGreaterThan(0);
    expect(b.data('g')['property-1']).toMatchObject({ name: 'Flat', currency: 'INR' });
    expect(await b.mailbox.sync()).toBe(0);
  });
});
