import { describe, expect, it } from 'vitest';
import { ReviewList } from '@/components/import/ReviewList';
import { html } from './render';

describe('ReviewList', () => {
  it('renders summary and filter controls for an empty review', () => {
    const out = html(
      <ReviewList
        model={
          {
            changes: [],
            rows: [],
            counts: { all: 0, attention: 0, wont: 0, duplicates: 0 },
            selected: [],
            people: [],
            equal: new Set(),
            summary: { expenses: 0, settlements: 0, total: 0n },
          } as never
        }
        filter="all"
        groupCurrency="USD"
        note={null}
        nameOf={(name) => name}
        onFilter={() => {}}
        onTick={() => {}}
        onEdit={() => {}}
      />,
    );
    expect(out.toLowerCase()).toContain('expense');
    expect(out.toLowerCase()).toContain('all');
    expect(out.toLowerCase()).toContain('nothing here');
  });
});
