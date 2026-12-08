import { describe, expect, it } from 'vitest';

import { summarise, type OtaInstall } from '@/lib/otaUpdates';

const NOW = new Date('2026-12-08T12:00:00Z');
const NEW = 'new-update';
const OLD = 'old-update';
const EMB = 'embedded';

const row = (
  hash: string,
  current: string | null,
  lastSeen: string,
  over: Partial<OtaInstall> = {},
): OtaInstall => ({
  client_hash: hash,
  platform: 'android',
  runtime: 'native-5',
  channel: 'production',
  current_update_id: current,
  embedded_update_id: EMB,
  latest_update_id: NEW,
  latest_message: 'fix lists',
  latest_created_at: '2026-12-07T10:00:00Z',
  last_seen: lastSeen,
  ...over,
});

describe('OTA adoption counting', () => {
  it('splits active installs into latest, embedded and older; 30-day installs include stale ones', () => {
    const [g] = summarise(
      [
        row('a', NEW, '2026-12-08T01:00:00Z'),
        row('b', NEW, '2026-12-05T01:00:00Z'),
        row('c', EMB, '2026-12-07T01:00:00Z'),
        row('d', null, '2026-12-07T01:00:00Z'),
        row('e', OLD, '2026-12-06T01:00:00Z', {
          latest_update_id: OLD,
          latest_created_at: '2026-12-01T00:00:00Z',
        }),
        row('f', OLD, '2026-11-20T01:00:00Z'), // checked in 30d, not 7d
      ],
      NOW,
    );
    expect(g.latest).toEqual({ id: NEW, message: 'fix lists', createdAt: '2026-12-07T10:00:00Z' });
    expect(g.installs30).toBe(6);
    expect(g.installs7).toBe(5);
    expect(g.onLatest).toBe(2);
    expect(g.onEmbedded).toBe(2);
    expect(g.onOlder).toBe(1);
    expect(g.updates.map((u) => [u.id, u.running])).toEqual([
      [NEW, 2],
      [OLD, 1],
    ]);
  });

  it('keeps platforms, runtimes and channels apart, and handles no rows', () => {
    const groups = summarise(
      [
        row('a', NEW, '2026-12-08T01:00:00Z'),
        row('a', NEW, '2026-12-08T01:00:00Z', { platform: 'ios' }),
      ],
      NOW,
    );
    expect(groups.map((g) => g.platform)).toEqual(['android', 'ios']);
    expect(summarise([], NOW)).toEqual([]);
  });

  it('a group with no published update counts everyone as embedded or older, none on latest', () => {
    const [g] = summarise(
      [
        row('a', null, '2026-12-08T01:00:00Z', {
          latest_update_id: null,
          latest_message: null,
          latest_created_at: null,
        }),
      ],
      NOW,
    );
    expect(g.latest).toBeNull();
    expect([g.onLatest, g.onEmbedded, g.onOlder]).toEqual([0, 1, 0]);
  });
});
