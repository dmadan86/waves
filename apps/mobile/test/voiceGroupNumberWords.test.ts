import { describe, expect, it } from 'vitest';
import { parseVoiceExpenses } from '../src/lib/voiceExpense';

describe('a group name heard with its number as a word', () => {
  it('files both expenses to "testing 1" from "testing one"', () => {
    const result = parseVoiceExpenses(
      'add expense 8000 for my food and 3000 for ventilation add to testing one group',
      [
        { id: 't1', name: 'testing 1' },
        { id: 'goa', name: 'Goa Trip' },
      ],
    );
    expect(result.group).toEqual({ kind: 'existing', groupId: 't1' });
    expect(result.parts?.map((part) => [part.amountMajor, part.note])).toEqual([
      [8000, 'food'],
      [3000, 'ventilation'],
    ]);
  });
});
