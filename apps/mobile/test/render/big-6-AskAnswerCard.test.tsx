import { describe, expect, it } from 'vitest';
import { AskAnswerCard } from '@/components/ask/AskAnswerCard';
import { text } from './render';

describe('AskAnswerCard', () => {
  it('renders a stored text answer and its follow-up chip', () => {
    const message = {
      id: 'a1',
      role: 'answer',
      at: 1,
      turn: 1,
      source: 'local',
      intent: null,
      request: null,
      card: { kind: 'text', text: 'Your spending is on track.' },
      followUps: [{ id: 'f1', label: 'Show this month', intent: 'spending' }],
    } as never;
    const out = text(
      <AskAnswerCard message={message} onChip={() => {}} onFeedback={() => {}} busy={false} />,
    );
    expect(out).toContain('Your spending is on track.');
    expect(out).toContain('Show this month');
  });
});
