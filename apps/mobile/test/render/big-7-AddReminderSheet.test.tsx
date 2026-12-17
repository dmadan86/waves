import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('@waves/ui', async (load) => ({ ...(await load<typeof import('@waves/ui')>()), Sheet: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/data/personal', () => ({ localIsoDate: () => '2026-12-17', useUpsertPersonalRecord: () => ({ isPending: false, mutate: vi.fn() }) }));
vi.mock('@/data/personalDates', () => ({ useSaveDate: () => ({ isPending: false, mutate: vi.fn() }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => vi.fn() }));
import { AddReminderSheet } from '@/components/personal/AddReminderSheet';
import { html } from './render';

describe('AddReminderSheet', () => {
  it('renders a new reminder form with the supplied title', () => {
    const out = html(<AddReminderSheet visible currency="USD" today="2026-12-17" initialTitle="Rent" onClose={() => {}} />);
    expect(out).toContain('Rent');
    expect(out).toContain('Save');
  });
});
