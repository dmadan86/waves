import { describe, expect, it } from 'vitest';
import { parseVoiceExpense, parseVoiceExpenses } from '../src/lib/voiceExpense';

const groups = [
  { id: 't1', name: 'testing 1' },
  { id: 'trip2', name: 'Trip 2' },
  { id: 'goa', name: 'Goa Trip' },
];

describe('a group name heard with its number as a word', () => {
  it('files both expenses to "testing 1" from "testing one"', () => {
    const result = parseVoiceExpenses(
      'add expense 8000 for my food and 3000 for ventilation add to testing one group',
      groups,
    );
    expect(result.group).toEqual({ kind: 'existing', groupId: 't1' });
    expect(result.parts?.map((part) => [part.amountMajor, part.note])).toEqual([
      [8000, 'food'],
      [3000, 'ventilation'],
    ]);
  });
});

describe('a group name heard with its number as digits', () => {
  it.each([
    ['add 500 for food to testing 1 group', 't1'],
    ['add 500 for food in Trip 2', 'trip2'],
    ['add expense 500 for food to testing 1 group', 't1'],
  ])('review cards: "%s" is one 500 expense', (transcript, id) => {
    const result = parseVoiceExpenses(transcript, groups);
    expect(result.group).toEqual({ kind: 'existing', groupId: id });
    expect(result.parts).toBeUndefined();
    expect(result.items.map((item) => [item.amountMajor, item.note])).toEqual([[500, 'food']]);
  });

  it('review cards: an amount after the group is still its own expense', () => {
    const result = parseVoiceExpenses('add 500 for food to testing 1 group 300 for taxi', groups);
    expect(result.group).toEqual({ kind: 'existing', groupId: 't1' });
    expect(result.parts?.map((part) => [part.amountMajor, part.note])).toEqual([
      [500, 'food'],
      [300, 'taxi'],
    ]);
  });

  it.each([
    ['add 500 for food to testing 1 group', 't1'],
    ['add 500 for food in Trip 2', 'trip2'],
  ])('single expense: "%s" reads 500, not 501', (transcript, id) => {
    const result = parseVoiceExpense(transcript, groups);
    expect(result.groupId).toBe(id);
    expect(result.amountMajor).toBe(500);
  });

  it.each(['500 for food testing1', '500 for food testing 1'])(
    'review cards find the group in "%s" like the single-expense reader',
    (transcript) => {
      const result = parseVoiceExpenses(transcript, groups);
      expect(result.group).toEqual({ kind: 'existing', groupId: 't1' });
      expect(result.items.map((item) => [item.amountMajor, item.note])).toEqual([[500, 'food']]);
      expect(parseVoiceExpense(transcript, groups).groupId).toBe('t1');
    },
  );
});

describe('the group never lingers in the note', () => {
  it.each([
    ['add 500 for food to goa trip group', 'goa'],
    ['add 500 for food to group goa trip', 'goa'],
    ['add 500 for food to testing 1 group', 't1'],
    ['add 500 for food to testing1 group', 't1'],
    ['add 500 for food in Trip 2', 'trip2'],
  ])('single expense: "%s" has the note "food"', (transcript, id) => {
    const result = parseVoiceExpense(transcript, groups);
    expect(result.groupId).toBe(id);
    expect(result.note).toBe('food');
  });

  it('keeps "group" when it is part of the description', () => {
    expect(parseVoiceExpense('500 for group dinner', groups).note).toBe('group dinner');
  });
});
