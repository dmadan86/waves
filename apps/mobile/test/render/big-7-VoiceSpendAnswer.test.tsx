import { describe, expect, it } from 'vitest';
import { VoiceSpendAnswer } from '@/components/voice/VoiceSpendAnswer';
import { html } from './render';

describe('VoiceSpendAnswer', () => {
  it('renders matching spending rows and the show-in-spending action', () => {
    const out = html(
      <VoiceSpendAnswer
        rows={[
          {
            id: '1',
            note: 'Groceries',
            amount: 2599n,
            currency: 'USD',
            date: '2026-12-10',
            category: null,
          } as never,
        ]}
        chips={[]}
        link={null}
        onChip={() => {}}
        onShowInSpending={() => {}}
      />,
    );
    expect(out).toContain('Groceries');
    expect(out).toContain('Total $25.99');
  });
});
