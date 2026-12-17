import { describe, expect, it } from 'vitest';
import { AskAnswerCard } from '@/components/ask/AskAnswerCard';
import { text } from './render';

const base = {
  id: 'a2',
  role: 'answer',
  at: 1,
  turn: 1,
  source: 'local',
  intent: null,
  request: null,
  followUps: [],
  quick: false,
};
describe('AskAnswerCard answer variants', () => {
  it('shows total and error cards with their different feedback behavior', () => {
    const total = text(
      <AskAnswerCard
        message={
          {
            ...base,
            card: {
              kind: 'total',
              text: 'This month total',
              amounts: [{ minor: '24500', currency: 'USD' }],
              change: { pct: -5, period: 'last month' },
            },
          } as never
        }
        onChip={() => {}}
        onFeedback={() => {}}
        busy={false}
      />,
    );
    expect(total).toContain('This month');
    const error = text(
      <AskAnswerCard
        message={{ ...base, card: { kind: 'error', text: 'Could not answer that' } } as never}
        onChip={() => {}}
        onFeedback={() => {}}
        busy
      />,
    );
    expect(error).toContain('Could not answer that');
    const upsell = text(
      <AskAnswerCard
        message={
          {
            ...base,
            card: {
              kind: 'upsell',
              text: 'Unlock more',
              body: 'Try the full assistant',
              chips: [],
            },
          } as never
        }
        onChip={() => {}}
        onFeedback={() => {}}
        busy={false}
      />,
    );
    expect(upsell).toContain('Unlock more');
    const action = text(
      <AskAnswerCard
        message={
          {
            ...base,
            card: {
              kind: 'action',
              action: 'add_expense',
              text: 'Review taxi expense',
              heard: 'Add taxi',
            },
          } as never
        }
        onChip={() => {}}
        onFeedback={() => {}}
        busy
      />,
    );
    expect(action).toContain('Review taxi expense');
    const sentence = text(
      <AskAnswerCard
        message={{ ...base, card: { kind: 'text', text: 'Saved on 2026-12-17' } } as never}
        onChip={() => {}}
        onFeedback={() => {}}
        busy={false}
        readOnly
      />,
    );
    expect(sentence).toMatch(/Saved|Dec/);
  });
});
