import { describe, expect, it } from 'vitest';

import { restorableDeletes } from '../src/data/recentActivity';

const row = (id: string, verb: string, objectId: string | null = 'e1', type = 'expense') => ({
  id,
  verb,
  object_type: type,
  object_id: objectId,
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
});
