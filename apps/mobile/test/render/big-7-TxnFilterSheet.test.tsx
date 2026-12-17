import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('@waves/ui', async (load) => ({ ...(await load<typeof import('@waves/ui')>()), Sheet: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/Category', () => ({ CategoryPicker: () => <span>Category options</span> }));
import { TxnFilterSheet } from '@/components/personal/TxnFilterSheet';
import { html } from './render';

describe('TxnFilterSheet', () => {
  it('shows filters and active payment methods', () => {
    const out = html(<TxnFilterSheet visible value={{ category: null, method: 'card', minMajor: '', maxMajor: '', reimbursable: true, hasReceipt: false }} methods={['card']} methodLabel={() => 'Card'} onClose={() => {}} onChange={() => {}} onClear={() => {}} />);
    expect(out).toContain('Card');
    expect(out).toContain('Reimbursable');
    expect(out).toContain('Has a receipt');
  });
});
