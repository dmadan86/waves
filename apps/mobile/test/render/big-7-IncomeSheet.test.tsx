import { describe, expect, it, vi } from 'vitest';
import { IncomeSheet } from '@/components/forecast/IncomeSheet';
import { html } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));

describe('IncomeSheet', () => {
  it('renders an income entry form', () => {
    const out = html(
      <IncomeSheet
        visible
        stream={null}
        currency="USD"
        today="2026-12-17"
        onSave={() => {}}
        onClose={() => {}}
      />,
    );
    expect(out.toLowerCase()).toContain('income');
    expect(out).toContain('Name');
  });
});
