import { describe, expect, it } from 'vitest';
import {
  addVoice,
  dropVoice,
  EMPTY_VOICE_ADDED,
  markSeen,
  newVoiceIds,
} from '../src/lib/voiceAdded';

describe('voice-added marks', () => {
  it('tracks unseen ids by group and drops entries absent from live data', () => {
    const state = addVoice(EMPTY_VOICE_ADDED, 'g1', ['a', 'b'], 10);
    expect(newVoiceIds(state, 'g1')).toEqual(['a', 'b']);
    expect(newVoiceIds(state, 'g1', new Set(['b']))).toEqual(['b']);
    expect(newVoiceIds(state, 'g2')).toEqual([]);
    expect(newVoiceIds(markSeen(state, 'g1', 10), 'g1')).toEqual([]);
  });
  it('overwrites moved ids and forgets individual marks', () => {
    const state = addVoice(addVoice(EMPTY_VOICE_ADDED, 'old', ['x'], 1), 'new', ['x'], 2);
    expect(newVoiceIds(state, 'old')).toEqual([]);
    expect(newVoiceIds(dropVoice(state, 'x'), 'new')).toEqual([]);
  });
});
