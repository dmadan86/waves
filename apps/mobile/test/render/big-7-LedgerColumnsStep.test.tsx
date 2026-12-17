import { describe, expect, it } from 'vitest';
import { LedgerColumnsStep } from '@/components/import/LedgerColumnsStep';
import { html } from './render';

describe('LedgerColumnsStep', () => {
  it('shows column names and an import notice', () => {
    const out = html(
      <LedgerColumnsStep
        rows={[]}
        headers={['Date', 'Description', 'Amount']}
        mapping={{ headerRow: 0, amount: null, debit: null, credit: null } as never}
        onChange={() => {}}
        onContinue={() => {}}
        notice="Wallet export detected"
        fallbackCurrency="USD"
        idSeed="test"
        country={null}
        today="2026-12-17"
        clearance={0}
      />,
    );
    expect(out).toContain('Date');
    expect(out).toContain('Wallet export detected');
  });
});
