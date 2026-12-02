import { describe, expect, it } from 'vitest';

import { removeAdded, upsertAdded } from '../src/lib/voiceSessionAdded';

describe('voice session Added list', () => {
  it('puts a new add on top and edits one in place', () => {
    const list = upsertAdded(upsertAdded([], { id: 'a', n: 1 }), { id: 'b', n: 2 });
    expect(list.map((x) => x.id)).toEqual(['b', 'a']);
    expect(upsertAdded(list, { id: 'a', n: 9 })).toEqual([
      { id: 'b', n: 2 },
      { id: 'a', n: 9 },
    ]);
  });

  it('undo removes the expense from the list', () => {
    const list = [{ id: 'b' }, { id: 'a' }];
    expect(removeAdded(list, 'b')).toEqual([{ id: 'a' }]);
    expect(removeAdded(list, null)).toEqual(list);
  });
});
