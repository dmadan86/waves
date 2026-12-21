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
  ])('%s is one expense', (text, expected) => {
    expect(amounts(text)).toEqual(expected);
  });

  it.each([
    ['300 for lunch and 44 for tea', 2],
    ['lunch 300 and tea 44', 2],
    ['300 and 500', 2],
    ['350 and 44', 2],
    ['300 and 44 for lunch', 1],
  ])('%s keeps its own count (%i)', (text, count) => {
    const result = parseVoiceExpenses(text, []);
    expect((result.parts ?? result.items).length).toBe(count);
    expect(result.splitAlternative).toBeUndefined();
  });

  it('offers the two-expense reading as a choice', () => {
    expect(parseVoiceExpenses('300 and 44', []).splitAlternative).toEqual([300, 44]);
    expect(parseVoiceExpenses('three hundred and forty four', []).splitAlternative).toBeUndefined();
  });

  it('helper rules', () => {
    expect(joinSpokenAmounts('300 and 44')?.text).toBe('344');
    expect(joinSpokenAmounts('300 and 44.')?.text).toBe('344');
    expect(joinSpokenAmounts('300 and 100')).toBeNull();
    expect(joinSpokenAmounts('300 and tea 44')).toBeNull();
    expect(joinSpokenAmounts('300')).toBeNull();
  });
});

describe('agent result', () => {
  const spend = (amountMinor: string) =>
    ({
      type: 'add_personal',
      amountMinor,
      currency: 'INR',
      description: '',
      category: null,
      date: null,
    }) as never;
  it('joins two bare amounts into one expense', () => {
    const out = joinSpokenAgentAmounts([spend('30000'), spend('4400')], '300 and 44.');
    expect(out).toHaveLength(1);
    expect((out[0] as { amountMinor: string }).amountMinor).toBe('34400');
  });
  it('leaves described or different amounts alone', () => {
    expect(
      joinSpokenAgentAmounts([spend('30000'), spend('4400')], '300 for lunch and 44 for tea'),
    ).toHaveLength(2);
    expect(joinSpokenAgentAmounts([spend('30000'), spend('9900')], '300 and 44')).toHaveLength(2);
  });
});
