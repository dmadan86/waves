import { describe, expect, it } from 'vitest';

import {
  describeUpdate,
  formatUpdateDate,
  shortUpdateId,
  storeUpdateRow,
  versionWithUpdate,
} from '@/lib/otaStatus';

const labels = { builtIn: 'Built-in', overTheAir: 'Over-the-air' };

describe('the app-updates line', () => {
  it('says built-in for the bundle that shipped with the binary', () => {
    expect(describeUpdate({ embedded: true, updateId: null, createdAt: null }, labels)).toBe(
      'Built-in',
    );
  });

  it('names the update and its date when running over the air', () => {
    expect(
      describeUpdate(
        {
          embedded: false,
          updateId: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
          createdAt: new Date('2026-11-10T10:00:00Z'),
        },
        labels,
      ),
    ).toBe('Over-the-air · 1a2b3c4d · 2026-11-10');
  });

  it('drops what is unknown instead of leaving a stray separator', () => {
    expect(describeUpdate({ embedded: false, updateId: null, createdAt: null }, labels)).toBe(
      'Over-the-air',
    );
    expect(shortUpdateId(undefined)).toBe('');
    expect(formatUpdateDate(new Date('nope'))).toBe('');
  });
});

describe('the version a device reports', () => {
  it('carries the OTA update id, and only for an OTA launch', () => {
    const ota = { embedded: false, updateId: '1a2b3c4d-5e6f-7a8b', createdAt: null };
    expect(versionWithUpdate('1.3.2', ota)).toBe('1.3.2+1a2b3c4d');
    expect(versionWithUpdate('1.3.2', { ...ota, embedded: true })).toBe('1.3.2');
    expect(versionWithUpdate('1.3.2', null)).toBe('1.3.2');
    expect(versionWithUpdate(null, ota)).toBeNull();
  });
});

describe('the store-update row', () => {
  it('offers the update only when the store version is newer', () => {
    expect(storeUpdateRow('1.4.1', '1.4.2')).toBe('available');
    expect(storeUpdateRow('1.4.1', '1.10.0')).toBe('available');
  });

  it('says up to date for an equal or older store version', () => {
    expect(storeUpdateRow('1.4.1', '1.4.1')).toBe('current');
    expect(storeUpdateRow('1.4.1', '1.4.0')).toBe('current');
  });

  it('shows no store row without a release policy', () => {
    expect(storeUpdateRow('1.4.1', null)).toBe('none');
  });
});
