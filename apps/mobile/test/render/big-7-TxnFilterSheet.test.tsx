import { describe, expect, it, vi } from 'vitest';
import { TxnFilterSheet } from '@/components/personal/TxnFilterSheet';
import { html } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/Category', () => ({ CategoryPicker: () => <span>Category options</span> }));

describe('TxnFilterSheet', () => {
  it('shows filters and active payment methods', () => {
    const out = html(
      <TxnFilterSheet
        visible
        value={{
          category: null,
          method: 'card',
          minMajor: '',
          maxMajor: '',
          reimbursable: true,
          hasReceipt: false,
        }}
        methods={['card']}
        methodLabel={() => 'Card'}
        onClose={() => {}}
        onChange={() => {}}
        onClear={() => {}}
      />,
    );
    expect(out).toContain('Card');
    expect(out).toContain('Reimbursable');
    expect(out).toContain('Has a receipt');
  });
});
