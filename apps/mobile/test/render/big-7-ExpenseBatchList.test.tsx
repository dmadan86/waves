import { describe, expect, it } from 'vitest';
import { ExpenseBatchList } from '@/components/voice/ExpenseBatchList';
import { html } from './render';

describe('ExpenseBatchList', () => {
  it('shows entered expenses and the batch total', () => {
    const out = html(
      <ExpenseBatchList
        rows={[
          { key: 'lunch', note: 'lunch', amount: 1250n, currency: 'USD', selected: true } as never,
        ]}
        fallbackNote="Expense"
        totalText="$12.50"
        editing={null}
        onEditAll={() => {}}
        onEditRow={() => {}}
        renderEditor={() => null}
        onToggle={() => {}}
        onRemove={() => {}}
      />,
    );
    expect(out).toContain('Lunch');
    expect(out).toContain('$12.50');
  });
});
