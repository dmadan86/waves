import { describe, expect, it } from 'vitest';
import { coupleStructure, losesCoupleData } from '../src/lib/backup/coupleStructure';
import { active, shouldNotify, transition, uploadPercent } from '../src/lib/backup/progress';
import { backupFailure } from '../src/lib/backup/failure';

describe('backup pure behavior', () => {
  it('counts records and tombstones and detects missing local data', () => {
    const backup = coupleStructure([
      {
        groupId: 'g',
        former: false,
        records: JSON.stringify([{ id: 'a' }, { id: 'b', deleted: true }]),
      },
    ] as never);
    expect(backup).toMatchObject({
      groups: 1,
      records: 2,
      tombstones: 1,
      byGroup: { g: { recordIds: ['a'], tombstoneIds: ['b'] } },
    });
    expect(losesCoupleData(backup, backup)).toBe(false);
    expect(losesCoupleData(backup, coupleStructure([]))).toBe(true);
    expect(() =>
      coupleStructure([{ groupId: 'g', former: false, records: '{}' }] as never),
    ).toThrow('invalid couple backup structure');
  });
  it('clamps progress and rejects invalid transitions', () => {
    expect(uploadPercent(0, 0)).toBeNull();
    expect(uploadPercent(100, 100)).toBe(94);
    expect(active({ status: 'paused', percent: 30 })).toBe(true);
    expect(
      transition({ status: 'complete', percent: 100 }, { status: 'uploading', percent: 15 }),
    ).toEqual({ status: 'complete', percent: 100 });
    expect(
      transition({ status: 'uploading', percent: 70 }, { status: 'complete', percent: 90 }),
    ).toEqual({ status: 'uploading', percent: 70 });
    expect(
      shouldNotify(
        { status: 'uploading', percent: 20 },
        { status: 'uploading', percent: 21 },
        1000,
      ),
    ).toBe(true);
  });
  it('maps network and unknown failures to stable public categories', () => {
    expect(backupFailure(new Error('fetch offline'))).toEqual({ code: 'NETWORK', kind: 'network' });
    expect(backupFailure('bad payload')).toEqual({ code: 'UNKNOWN', kind: 'other' });
  });
});
