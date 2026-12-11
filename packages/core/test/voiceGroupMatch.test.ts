import { describe, expect, it } from 'vitest';
import {
  bindGroupNameNumbers,
  rankSpokenGroups,
  resolveSpokenGroup,
  unbindGroupNameNumbers,
} from '../src/voice/names';
import { parseVoiceIntent } from '../src/voice/intent';
const groups = [
  { id: 'goa', name: 'Goa Trip' },
  { id: 'ooty', name: 'Ooty Trip' },
  { id: 'flat', name: 'Flat Expenses' },
];
describe('spoken group alignment', () => {
  it.each(['Goa Express', 'go a trip', 'goa tip', 'goa expenses', 'goa trips', 'goa'])(
    'uses the distinctive anchor in %s',
    (phrase) => {
      expect(resolveSpokenGroup(phrase, groups)).toMatchObject({ status: 'resolved', id: 'goa' });
    },
  );
  it.each(['dinner', 'petrol', 'the flat rent', 'office supplies', 'trip tickets'])(
    'rejects description %s',
    (phrase) => {
      expect(resolveSpokenGroup(phrase, groups).status).toBe('unresolved');
    },
  );
  it('keeps shared anchors ambiguous regardless of order or current group', () => {
    const rivals = [...groups, { id: 'goaflat', name: 'Goa Flat' }];
    for (const ordered of [rivals, [...rivals].reverse()]) {
      expect(resolveSpokenGroup('Goa Express', ordered)).toMatchObject({
        status: 'ambiguous',
        candidates: [{ id: 'goa' }, { id: 'goaflat' }],
      });
      expect(
        parseVoiceIntent('300 rupees for Goa Express', { groups: ordered, currentGroupId: 'goa' })
          .groupSource,
      ).toBe('ambiguous');
    }
  });
  it('keeps a weak anchor with extra heard words as a suggestion', () => {
    expect(resolveSpokenGroup('Goa travel', groups)).toMatchObject({
      status: 'ambiguous',
      candidates: [{ id: 'goa' }],
    });
  });
  it('retains real description words', () => {
    expect(parseVoiceIntent('300 rupees for Goa Express dinner', { groups }).remainder).toContain(
      'dinner',
    );
  });
  it('asks about alternative-only and conflicting group evidence', () => {
    for (const transcript of ['300 rupees dinner', '300 rupees dinner in Ooty Trip']) {
      const intent = parseVoiceIntent(transcript, {
        groups,
        alternatives: ['300 rupees dinner in Goa Trip'],
      });
      expect(intent.groupSource).toBe('ambiguous');
      expect(intent.targetGroupId).toBeUndefined();
      expect(intent.groupHint?.candidates?.some((c) => c.id === 'goa')).toBe(true);
    }
  });
});

it('does not confidently swallow a second correction as part of a group name', () => {
  expect(
    resolveSpokenGroup('Flat 4B, paid cash', [{ id: 'flat', name: 'Flat 4B' }], false).status,
  ).toBe('unresolved');
});

it('keeps identifiers literal and full names ahead of partial rivals', () => {
  const rivals = [
    { id: 'b', name: 'Flat 4B' },
    { id: 'c', name: 'Flat 4C' },
  ];
  expect(resolveSpokenGroup('Flat 4B', rivals)).toMatchObject({ status: 'resolved', id: 'b' });
  expect(resolveSpokenGroup('Flat 5B', rivals, false).status).toBe('unresolved');
  expect(parseVoiceIntent('300 dinner to Flat 4B', { groups: rivals }).targetGroupId).toBe('b');
  expect(
    resolveSpokenGroup('Goa', [
      { id: 'a', name: 'Goa' },
      { id: 'b', name: 'Goa Trip' },
    ]),
  ).toMatchObject({ status: 'resolved', id: 'a' });
});

it.each(['गोवा यात्रा', 'தமிழ் பயணம்', 'رحلة دبي', '\u200fرحلة دبي\u200f'])(
  'routes script name %s',
  (name) => {
    const refs = [
      { id: 'script', name },
      { id: 'empty', name: null },
      { id: 'blank', name: '  ' },
    ];
    expect(resolveSpokenGroup(name, refs)).toMatchObject({ status: 'resolved', id: 'script' });
    expect(parseVoiceIntent(`300 dinner in ${name}`, { groups: refs }).targetGroupId).toBe(
      'script',
    );
  },
);

it('preserves Tamil vowel marks', () => {
  const refs = [
    { id: 'a', name: 'கல்' },
    { id: 'b', name: 'கால்' },
  ];
  expect(resolveSpokenGroup('கால்', refs)).toMatchObject({ status: 'resolved', id: 'b' });
});

it('does not route a member through a shared group word', () => {
  expect(
    parseVoiceIntent('300 dinner for Arjun', {
      groups: [{ id: 'trip', name: 'Arjun Trip' }],
      members: [{ id: 'arjun', name: 'Arjun' }],
    }).targetGroupId,
  ).toBeUndefined();
});

it.each(['Goa Trip', 'Goa Trips'])('prefers the exact group %s over fuzzy rivals', (name) => {
  const rivals = [
    { id: 'singular', name: 'Goa Trip' },
    { id: 'plural', name: 'Goa Trips' },
  ];
  const id = name === 'Goa Trip' ? 'singular' : 'plural';
  for (const ordered of [rivals, [...rivals].reverse()]) {
    expect(resolveSpokenGroup(name, ordered)).toMatchObject({
      status: 'resolved',
      id,
      exact: true,
    });
    expect(
      parseVoiceIntent(`300 rupees dinner in ${name}`, { groups: ordered }).targetGroupId,
    ).toBe(id);
  }
});

it('masks leftover identifier digits after extracting the group', () => {
  const intent = parseVoiceIntent('300 rupees for room 4B in Goa Trip', { groups });
  expect(intent.targetGroupId).toBe('goa');
  expect(intent.remainder).toContain('300 rupees for room');
  expect(intent.remainder).not.toMatch(/4b/i);
});

describe('spoken numbers in group names', () => {
  const numbered = [
    { id: 't1', name: 'testing 1' },
    { id: 'test', name: 'Test' },
    { id: 'trip2', name: 'Trip 2' },
    { id: 'trip3', name: 'Trip 3' },
  ];
  it.each(['testing one', 'Testing-One group', 'testing1', 'the testing one', 'Testing 1'])(
    'reads %s as "testing 1"',
    (phrase) => {
      expect(resolveSpokenGroup(phrase, numbered, false)).toMatchObject({
        status: 'resolved',
        id: 't1',
      });
    },
  );
  it('picks the numbered trip that was said', () => {
    expect(resolveSpokenGroup('trip two', numbered, false)).toMatchObject({ id: 'trip2' });
    expect(resolveSpokenGroup('trip three', numbered, false)).toMatchObject({ id: 'trip3' });
  });
  it('reads compound numbers', () => {
    expect(
      resolveSpokenGroup('batch twenty one', [{ id: 'b', name: 'Batch 21' }], false),
    ).toMatchObject({ status: 'resolved', id: 'b' });
  });
  it('finds "Goa 2025" from "goa"', () => {
    expect(resolveSpokenGroup('goa', [{ id: 'goa', name: 'Goa 2025' }])).toMatchObject({
      status: 'resolved',
      id: 'goa',
    });
  });
  it('prefers the exact name over a longer one', () => {
    expect(resolveSpokenGroup('test', numbered, false)).toMatchObject({
      status: 'resolved',
      id: 'test',
    });
  });
  it('reads a trailing "to" as 2 only when a group ends in 2', () => {
    expect(resolveSpokenGroup('trip to', numbered, false)).toMatchObject({ id: 'trip2' });
    expect(resolveSpokenGroup('trip to', [{ id: 'trip3', name: 'Trip 3' }], false).status).toBe(
      'unresolved',
    );
  });
  it('never reads "for" as 4 without a group ending in 4', () => {
    expect(resolveSpokenGroup('trip for', numbered, false).status).not.toBe('resolved');
    expect(
      resolveSpokenGroup('trip for', [...numbered, { id: 'trip4', name: 'Trip 4' }], false),
    ).toMatchObject({ id: 'trip4' });
  });
  it('picks a near spelling when one group is clearly closest', () => {
    expect(resolveSpokenGroup('testng one', numbered, false)).toMatchObject({
      status: 'resolved',
      id: 't1',
    });
    expect(resolveSpokenGroup('wifi', [{ id: 'w', name: 'Wi-Fi' }], false)).toMatchObject({
      id: 'w',
    });
  });
  it('ranks look-alike groups first for the chooser', () => {
    const rows = [
      { id: 'a', name: 'Office' },
      { id: 'b', name: 'Flat' },
      { id: 't1', name: 'testing 1' },
    ];
    expect(rankSpokenGroups('testing won', rows).map((g) => g.id)).toEqual(['t1', 'a', 'b']);
  });
  it('resolves the group in the sentence heard on a phone', () => {
    const intent = parseVoiceIntent(
      'add expense 8000 for my food and 3000 for ventilation add to testing one group',
      { groups: numbered },
    );
    expect(intent.targetGroupId).toBe('t1');
    expect(intent.items?.map((item) => item.amountMinor)).toEqual([800000n, 300000n]);
  });
  it.each([
    ['add 500 for food to testing 1 group', 't1'],
    ['add 500 for food to testing1 group', 't1'],
    ['add 500 for food in Trip 2', 'trip2'],
  ])('never reads the group number in "%s" as money', (transcript, id) => {
    const intent = parseVoiceIntent(transcript, { groups: numbered });
    expect(intent.targetGroupId).toBe(id);
    expect(intent.amountMinor).toBe(50000n);
    expect(intent.items).toBeUndefined();
    expect(intent.remainder).toBe('500 for food');
  });
  it.each(['500 for food testing1', '500 for food testing 1'])(
    'finds a full numbered name with no routing word in "%s"',
    (transcript) => {
      const intent = parseVoiceIntent(transcript, { groups: numbered });
      expect(intent.targetGroupId).toBe('t1');
      expect(intent.remainder).toBe('500 for food');
    },
  );
  it('still reads an amount said after the group', () => {
    const intent = parseVoiceIntent('add 500 for food to testing 1 group 300 for taxi', {
      groups: numbered,
    });
    expect(intent.targetGroupId).toBe('t1');
    expect(intent.items?.map((item) => [item.amountMinor, item.description])).toEqual([
      [50000n, 'food'],
      [30000n, 'taxi'],
    ]);
  });
  it('leaves a number alone when it does not complete a group name', () => {
    expect(bindGroupNameNumbers('testing 12 for tea', numbered)).toBe('testing 12 for tea');
    expect(bindGroupNameNumbers('trip 2000 dinner', numbered)).toBe('trip 2000 dinner');
    expect(unbindGroupNameNumbers(bindGroupNameNumbers('to Trip 2 now', numbered))).toBe(
      'to Trip 2 now',
    );
  });
  it('hears "trip to group" as Trip 2 only when Trip 2 exists', () => {
    expect(
      parseVoiceIntent('500 for dinner in trip to group', { groups: numbered }).targetGroupId,
    ).toBe('trip2');
    expect(
      parseVoiceIntent('500 for dinner trip for group', { groups: numbered }).targetGroupId,
    ).toBeUndefined();
  });
});
