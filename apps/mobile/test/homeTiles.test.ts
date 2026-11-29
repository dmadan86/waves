import { describe, expect, it } from 'vitest';

import { familyTileCaption } from '../src/lib/homeTiles';

describe('familyTileCaption', () => {
  it('says who owes whom, from the signed balance', () => {
    expect(familyTileCaption(500n)).toEqual({ kind: 'owed', amount: 500n });
    expect(familyTileCaption(-150n)).toEqual({ kind: 'owe', amount: 150n });
    expect(familyTileCaption(0n)).toEqual({ kind: 'settled', amount: 0n });
  });
});
