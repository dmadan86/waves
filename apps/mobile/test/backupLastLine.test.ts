import { describe, expect, it } from 'vitest';

import { relativeTime } from '@/data/activity';
import { lastBackupLine, lastBackupStatus, type LastBackupCopy } from '@/lib/backup/lastBackupLine';

const COPY: LastBackupCopy = {
  never: 'No backup yet',
  ok: 'Last backup: {when}',
  failed: 'Last backup failed',
  failedSince: 'Last backup failed. Last good one: {when}',
};

const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
const HOUR = 60 * 60 * 1000;
const stamp = (at: number): string => `@${at}`;

describe('lastBackupStatus', () => {
  it('is never when nothing has landed or broken', () => {
    expect(lastBackupStatus(null, null)).toEqual({ kind: 'never' });
  });

  it('is ok when the newest thing is a success', () => {
    expect(lastBackupStatus({ at: NOW }, null)).toEqual({ kind: 'ok', at: NOW });
    // A failure from before the last success is history, not news.
    expect(lastBackupStatus({ at: NOW }, NOW - HOUR)).toEqual({ kind: 'ok', at: NOW });
  });

  it('is failed when the newest thing is a failure, keeping the last good one', () => {
    expect(lastBackupStatus(null, NOW)).toEqual({ kind: 'failed', failedAt: NOW, lastOkAt: null });
    expect(lastBackupStatus({ at: NOW - HOUR }, NOW)).toEqual({
      kind: 'failed',
      failedAt: NOW,
      lastOkAt: NOW - HOUR,
    });
  });
});

describe('lastBackupLine', () => {
  it('says "No backup yet" with no retry', () => {
    expect(lastBackupLine({ kind: 'never' }, COPY, stamp)).toEqual({
      text: 'No backup yet',
      tone: 'muted',
      retry: false,
    });
  });

  it('names the date of the last success', () => {
    expect(lastBackupLine({ kind: 'ok', at: 5 }, COPY, stamp)).toEqual({
      text: 'Last backup: @5',
      tone: 'muted',
      retry: false,
    });
  });

  it('says a failure plainly and offers a retry', () => {
    expect(lastBackupLine({ kind: 'failed', failedAt: 9, lastOkAt: null }, COPY, stamp)).toEqual({
      text: 'Last backup failed',
      tone: 'negative',
      retry: true,
    });
    expect(lastBackupLine({ kind: 'failed', failedAt: 9, lastOkAt: 5 }, COPY, stamp)).toEqual({
      text: 'Last backup failed. Last good one: @5',
      tone: 'negative',
      retry: true,
    });
  });

  it('carries a relative age when the caller formats one', () => {
    const when = (at: number): string => relativeTime('en', new Date(at).toISOString(), NOW);
    expect(lastBackupLine({ kind: 'ok', at: NOW - 2 * HOUR }, COPY, when).text).toBe(
      'Last backup: 2 hours ago',
    );
  });
});
