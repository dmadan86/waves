import { describe, expect, it } from 'vitest';

import { rekeyUndoer } from '@/lib/assistantUndo';
import { consentHold } from '@/lib/voice/consentHold';

const base = {
  sheetOpen: false,
  agentServerOn: true,
  consentReady: false,
  statusReady: true,
  lastKnownOff: false,
  statusWaitOver: true,
};

describe('consentHold', () => {
  it('keeps holding past the status cap while consent is not loaded', () => {
    expect(consentHold(base)).toBe(true);
    expect(consentHold({ ...base, consentReady: true })).toBe(false);
  });
  it('caps only the status wait', () => {
    const wait = { ...base, agentServerOn: false, statusReady: false };
    expect(consentHold({ ...wait, statusWaitOver: false })).toBe(true);
    expect(consentHold(wait)).toBe(false);
  });
});

describe('rekeyUndoer', () => {
  it('moves the undo to the swapped id key', () => {
    const map = new Map([['a,b', () => 1]]);
    const ids = rekeyUndoer(map, ['a', 'b'], 'b', 'c');
    expect(ids).toEqual(['a', 'c']);
    expect(map.has('a,b')).toBe(false);
    expect(map.has('a,c')).toBe(true);
  });
});
