import { describe, expect, it } from 'vitest';

import { restorableDeletes, withinRestoreWindow } from '../src/data/recentActivity';

const row = (id: string, verb: string, objectId: string | null = 'e1', type = 'expense') => ({
  id,
  verb,
  object_type: type,
  object_id: objectId,
  created_at: new Date().toISOString(),
});

describe('restorableDeletes', () => {
  it('offers Restore only while the delete is the expense newest event', () => {
    // Newest first: deleted, then created.
    expect([...restorableDeletes([row('d1', 'deleted'), row('c1', 'created')])]).toEqual(['d1']);
  });

  it('drops a delete that a later restore has overtaken', () => {
    expect(
      restorableDeletes([row('r1', 'restored'), row('d1', 'deleted'), row('c1', 'created')]).size,
    ).toBe(0);
  });

  it('offers only the newest delete when an expense was deleted twice', () => {
    expect([
      ...restorableDeletes([
        row('d2', 'deleted'),
        row('r1', 'restored'),
        row('d1', 'deleted'),
        row('c1', 'created'),
      ]),
    ]).toEqual(['d2']);
  });

  it('judges each expense on its own and ignores other kinds of event', () => {
    const out = restorableDeletes([
      row('x', 'commented', 'e1'),
      row('d-a', 'deleted', 'e1'),
      row('d-b', 'deleted', 'e2'),
      row('e2-edit', 'edited', 'e2'),
      row('s1', 'deleted', 'p1', 'settlement'),
      row('n1', 'deleted', null),
    ]);
    expect([...out].sort()).toEqual(['d-a', 'd-b']);
  });

  it('stops offering a delete older than the 30-day restore window', () => {
    const old = { ...row('d-old', 'deleted'), created_at: '2026-01-01T00:00:00Z' };
    expect(restorableDeletes([old], Date.parse('2026-01-20T00:00:00Z')).size).toBe(1);
    expect(restorableDeletes([old], Date.parse('2026-02-05T00:00:00Z')).size).toBe(0);
    expect(withinRestoreWindow('2026-01-01T00:00:00Z', Date.parse('2026-01-31T00:00:00Z'))).toBe(
      true,
    );
    expect(withinRestoreWindow(null)).toBe(false);
  });
});
