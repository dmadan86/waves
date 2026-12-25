import { describe, expect, it, vi } from 'vitest';

import { ExpenseClarification } from '@/components/voice/ExpenseClarification';
import { ExpenseReviewList } from '@/components/voice/ExpenseReview';
import { html } from './render';

vi.mock('@/components/Category', () => ({ CategoryBadge: () => null }));

describe('Tell Waves review rows', () => {
  it('renders a doubted row in the list with its inline question', () => {
    const rows = [
      {
        key: 'a',
        category: 'food',
        title: 'coffee',
        secondary: 'Food · Today',
        amountText: '₹120',
        unresolved: false,
      },
      {
        key: 'b',
        category: 'food',
        title: 'food',
        secondary: 'Food · Today',
        amountText: '₹30,044',
        unresolved: true,
      },
    ];
    const out = html(
      <ExpenseReviewList
        rows={rows}
        editLabel="Edit expense"
        onOpen={() => {}}
        renderQuestion={() => (
          <ExpenseClarification
            options={[3004400n, 300400n, 34400n]}
            show={(m) => `₹${m / 100n}`}
            onPick={() => {}}
            onType={() => true}
            placeholder="Amount"
          />
        )}
      />,
    );
    expect(out).toContain('coffee');
    expect(out).toContain('food');
    expect(out).toContain('Which amount did you mean?');
    expect(out).toContain('₹30044');
    expect(out).toContain('Enter a different amount');
  });
});
