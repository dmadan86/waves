import { describe, expect, it } from 'vitest';

import { joinSpokenAgentAmounts } from '../src/lib/voiceAgentPlan';
import { joinSpokenAmounts } from '../src/lib/voice/joinSpokenAmounts';
import { parseVoiceExpenses } from '../src/lib/voiceExpense';

const amounts = (text: string) => parseVoiceExpenses(text, []).items.map((i) => i.amountMajor);

describe('two bare amounts heard as one spoken number', () => {
  it.each([
    ['300 and 44', [344]],
    ['300 & 44', [344]],
    ['300 44', [344]],
    ['300 and 44 rupees', [344]],
    ['3 hundred 44', [344]],
    ['three hundred and forty four', [344]],
    ['three hundred forty-four', [344]],
    ['2000 and 500', [2500]],
    ['1 lakh and 20 thousand', [120000]],
    ['1,000 and 50', [1050]],
    ['300 and 44 for lunch', [344]],
    ['lunch 300 and 44', [344]],
    ['spent 300 and 44 on lunch', [344]],
    ['₹300 and 44 rupees for lunch', [344]],
  ])('%s is one expense', (text, expected) => {
    expect(amounts(text)).toEqual(expected);
  });

  it.each([
    ['300 for lunch and 44 for tea', 2],
    ['lunch 300 and tea 44', 2],
    ['300 and 500', 2],
    ['350 and 44', 2],
  ])('%s keeps its own count (%i)', (text, count) => {
    const result = parseVoiceExpenses(text, []);
    expect((result.parts ?? result.items).length).toBe(count);
    expect(result.splitAlternative).toBeUndefined();
  });

  it('does not join when the round-unit rule fails', () => {
    expect(parseVoiceExpenses('300 and 500 for lunch', []).splitAlternative).toBeUndefined();
    expect(joinSpokenAmounts('300 and 500 for lunch')).toBeNull();
  });

  it('keeps the description on the joined expense', () => {
    for (const text of ['300 and 44 for lunch', 'lunch 300 and 44', 'spent 300 and 44 on lunch']) {
      const [item] = parseVoiceExpenses(text, []).items;
      expect(item?.note.toLowerCase()).toContain('lunch');
    }
  });

  it('offers the two-expense reading as a choice', () => {
    expect(parseVoiceExpenses('300 and 44 for lunch', []).splitAlternative).toEqual([300, 44]);
    expect(parseVoiceExpenses('300 and 44', []).splitAlternative).toEqual([300, 44]);
    expect(parseVoiceExpenses('three hundred and forty four', []).splitAlternative).toBeUndefined();
  });

  it('helper rules', () => {
    expect(joinSpokenAmounts('300 and 44')?.text).toBe('344');
    expect(joinSpokenAmounts('300 and 44.')?.text).toBe('344');
    expect(joinSpokenAmounts('300 and 100')).toBeNull();
    expect(joinSpokenAmounts('300 and tea 44')).toBeNull();
    expect(joinSpokenAmounts('300 for lunch and 44')).toBeNull();
    expect(joinSpokenAmounts('₹300 and 44 for lunch')?.text).toBe('₹344 for lunch');
    expect(joinSpokenAmounts('300')).toBeNull();
    expect(joinSpokenAmounts('lunch 100 and 2 samosas')).toBeNull();
    expect(joinSpokenAmounts('300 dollars and 44 cents for dinner')).toBeNull();
    expect(joinSpokenAmounts('300 and 44 cents')).toBeNull();
  });
});

describe('agent result', () => {
  const spend = (amountMinor: string, description = '') =>
    ({
      type: 'add_personal',
      amountMinor,
      currency: 'INR',
      description,
      category: null,
      date: null,
    }) as never;
  it('joins two bare amounts into one expense and says what it joined', () => {
    const out = joinSpokenAgentAmounts([spend('30000'), spend('4400')], '300 and 44.');
    expect(out.actions).toHaveLength(1);
    expect((out.actions[0] as { amountMinor: string }).amountMinor).toBe('34400');
    expect(out.from).toEqual(['30000', '4400']);
  });
  it('joins amounts that share one description', () => {
    const out = joinSpokenAgentAmounts(
      [spend('30000', 'Lunch'), spend('4400', 'Lunch')],
      '300 and 44 for lunch',
    );
    expect(out.actions).toHaveLength(1);
  });
  it('does not join shared expenses with a different group, payer or split', () => {
    const shared = (amountMinor: string, paidByMemberId: string) =>
      ({
        type: 'add_expense',
        amountMinor,
        currency: 'INR',
        description: '',
        groupId: 'g',
        paidByMemberId,
        split: { mode: 'equal', shares: [{ memberId: 'a', value: '1' }] },
      }) as never;
    expect(
      joinSpokenAgentAmounts([shared('30000', 'a'), shared('4400', 'a')], '300 and 44').actions,
    ).toHaveLength(1);
    expect(
      joinSpokenAgentAmounts([shared('30000', 'a'), shared('4400', 'b')], '300 and 44').actions,
    ).toHaveLength(2);
  });
  it('leaves described or different amounts alone', () => {
    const own = '300 for lunch and 44 for tea';
    expect(joinSpokenAgentAmounts([spend('30000'), spend('4400')], own).actions).toHaveLength(2);
    expect(
      joinSpokenAgentAmounts([spend('30000'), spend('9900')], '300 and 44').actions,
    ).toHaveLength(2);
  });
});
