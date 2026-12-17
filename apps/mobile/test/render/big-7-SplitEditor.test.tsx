import { describe, expect, it } from 'vitest';
import { SplitEntryField, SplitKindChips } from '@/components/expense/SplitEditor';
import { SplitKind } from '@/lib/split';
import { html } from './render';

describe('SplitEditor', () => {
  it('labels a participant amount and exposes split kind options', () => {
    const out = html(
      <>
        <SplitEntryField
          kind={SplitKind.Exact}
          currency="USD"
          value="12.50"
          onChange={() => {}}
          name="Asha"
        />
        <SplitKindChips value={SplitKind.Equal} onChange={() => {}} />
      </>,
    );
    expect(out).toContain('Asha');
    expect(out).toContain('12.50');
    expect(out.toLowerCase()).toContain('exact');
  });
});
