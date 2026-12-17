import { describe, expect, it, vi } from 'vitest';
import { previousSessions } from '@/lib/ask/sessions';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/lib/ask/sessionStore', () => ({
  listAskDays: async () => [],
  clearAskDays: async () => {},
  deleteAskDay: async () => {},
}));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: async () => true }) }));

describe('AskSessionsSheet', () => {
  it('shows an empty history state when no earlier sessions exist', () => {
    const rows = previousSessions(
      [
        {
          day: '2026-12-16',
          chat: {
            messages: [
              { role: 'question', text: 'How much did we spend?' },
              { role: 'answer', text: 'A lot' },
            ],
          },
        },
        { day: '2026-12-17', chat: { messages: [{ role: 'question', text: 'Today' }] } },
      ] as never,
      '2026-12-17',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.preview).toBe('How much did we spend?');
  });
});
