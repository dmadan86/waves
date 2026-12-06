import { describe, expect, it } from 'vitest';
import {
  decodeReport,
  lastDays,
  parseAscSegment,
  parsePlayCsv,
  totals,
  userSignal,
} from '@/lib/uninstalls';

const NOW = Date.parse('2026-12-06T00:00:00Z');

describe('userSignal', () => {
  it('flags dead tokens with no sign of life since', () => {
    expect(
      userSignal({ diedAt: '2026-11-01T00:00:00Z', lastSeen: '2026-10-30T00:00:00Z', now: NOW }),
    ).toBe('probably-uninstalled');
    expect(userSignal({ diedAt: '2026-11-01T00:00:00Z', lastSeen: null, now: NOW })).toBe(
      'probably-uninstalled',
    );
  });
  it('does not flag someone seen after the token died', () => {
    expect(
      userSignal({ diedAt: '2026-11-01T00:00:00Z', lastSeen: '2026-12-05T00:00:00Z', now: NOW }),
    ).toBeNull();
  });
  it('is inactive after 14 days on last seen alone', () => {
    expect(userSignal({ diedAt: null, lastSeen: '2026-11-20T00:00:00Z', now: NOW })).toBe(
      'inactive',
    );
    expect(userSignal({ diedAt: null, lastSeen: '2026-11-30T00:00:00Z', now: NOW })).toBeNull();
    expect(userSignal({ diedAt: null, lastSeen: null, now: NOW })).toBeNull();
  });
});

describe('parsePlayCsv', () => {
  const csv =
    'Date,Package Name,Daily User Installs,Daily User Uninstalls\n2026-12-01,app.waves.mobile,"1,200",30\n2026-12-02,app.waves.mobile,5,2\nTotal,,1,1\n';
  it('reads user columns and skips non-date rows', () => {
    expect(parsePlayCsv(csv)).toEqual([
      { day: '2026-12-01', installs: 1200, uninstalls: 30 },
      { day: '2026-12-02', installs: 5, uninstalls: 2 },
    ]);
  });
  it('falls back to event columns', () => {
    expect(parsePlayCsv('Date,Install events,Uninstall events\n2026-12-01,4,1\n')).toEqual([
      { day: '2026-12-01', installs: 4, uninstalls: 1 },
    ]);
  });
  it('decodes UTF-16LE with BOM', () => {
    const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(csv, 'utf16le')]);
    expect(parsePlayCsv(decodeReport(bytes))).toHaveLength(2);
  });
  it('returns nothing when columns are missing', () => {
    expect(parsePlayCsv('Date,Foo\n2026-12-01,1\n')).toEqual([]);
  });
});

describe('parseAscSegment', () => {
  it('sums installs and deletes per day', () => {
    const tsv =
      'Date\tApp Name\tEvent\tDownload Type\tCounts\n2026-12-01\tWaves\tInstall\tFirst-time download\t10\n2026-12-01\tWaves\tDelete\t\t3\n2026-12-01\tWaves\tDelete\t\t2\n2026-12-01\tWaves\tOther\t\t9\n';
    expect(parseAscSegment(tsv)).toEqual([{ day: '2026-12-01', installs: 10, uninstalls: 5 }]);
  });
});

describe('totals', () => {
  it('computes net over the newest 30 days', () => {
    const days = Array.from({ length: 40 }, (_, i) => ({
      day: `2026-11-${String(i + 1).padStart(2, '0')}`,
      installs: 2,
      uninstalls: 1,
    }));
    const last = lastDays(days);
    expect(last).toHaveLength(30);
    expect(totals(last)).toEqual({ installs: 60, uninstalls: 30, net: 30 });
  });
});
