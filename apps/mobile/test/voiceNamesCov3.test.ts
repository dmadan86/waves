import { describe, expect, it } from 'vitest';
import { EMPTY_NAME_MEMORY, parseNameMemory, recordNamePick } from '../src/lib/voiceNames';

describe('voice name memory', () => {
  it('drops malformed stored records and accepts valid corrections', () => {
    expect(parseNameMemory('oops')).toBe(EMPTY_NAME_MEMORY);
    expect(
      parseNameMemory(
        JSON.stringify({
          v: 1,
          corrections: [
            { heard: 'x', count: 0 },
            { heard: 'ravi', memberId: 'm', groupId: 'g', count: 1, at: 4 },
          ],
          aliases: [],
        }),
      ).corrections,
    ).toHaveLength(1);
  });
  it('learns a repeated one-word correction as an alias', () => {
    const pick = {
      heard: 'Renny',
      memberId: 'm',
      groupId: 'g',
      now: 2,
      members: [{ id: 'm', name: 'Ravindra', isMe: false }],
    };
    const once = recordNamePick(EMPTY_NAME_MEMORY, pick);
    const twice = recordNamePick(once, { ...pick, now: 3 });
    expect(twice.corrections[0]?.count).toBe(2);
    expect(twice.aliases).toEqual([{ alias: 'Renny', memberId: 'm', groupId: 'g' }]);
  });
});
