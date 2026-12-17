import { describe, expect, it } from 'vitest';
import { AskAnswerCard } from '@/components/ask/AskAnswerCard';
import { text } from './render';

describe('read-only AskAnswerCard', () => {
  it('shows the saved answer without requiring feedback controls', () => {
    const message = {
      id: 'a2',
      role: 'answer',
      at: 1,
      turn: 1,
      source: 'local',
      intent: null,
      request: null,
      card: { kind: 'text', text: 'Saved answer' },
      followUps: [],
    } as never;
    expect(
      text(
        <AskAnswerCard
          message={message}
          onChip={() => {}}
          onFeedback={() => {}}
          busy={false}
          readOnly
        />,
      ),
    ).toContain('Saved answer');
  });
});
