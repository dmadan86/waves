// @vitest-environment happy-dom
import type { ReactNode } from 'react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AskSessionsSheet } from '@/components/ask/AskSessionsSheet';

import { fakeClock } from './covD-F5-util';
import { flush, mount } from './covD-mount';

const h = vi.hoisted(() => ({
  days: [] as unknown[],
  confirm: vi.fn(async () => true),
  del: vi.fn(async () => undefined),
  clear: vi.fn(async () => undefined),
}));
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children, visible }: { children: ReactNode; visible: boolean }) =>
    visible ? children : null,
}));
vi.mock('@/lib/ask/sessionStore', () => ({
  listAskDays: async () => h.days,
  clearAskDays: (...a: unknown[]) => h.clear(...(a as [])),
  deleteAskDay: (...a: unknown[]) => h.del(...(a as [])),
}));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: h.confirm }) }));

const day = (d: string, qs: string[]) => ({
  day: d,
  chat: { messages: qs.map((text) => ({ role: 'question', text })) },
});

describe('AskSessionsSheet (mounted)', () => {
  it('shows empty state, then rows; opens, deletes by long press, clears all', async () => {
    h.days = [];
    const onOpen = vi.fn();
    const onDeleted = vi.fn();
    const e = await mount(
      <AskSessionsSheet
        visible
        onClose={vi.fn()}
        ownerId="u1"
        today="2026-12-17"
        onOpen={onOpen}
      />,
    );
    expect(e.text().length).toBeGreaterThan(0);
    await e.unmount();

    const tick = fakeClock();
    h.days = [
      day('2026-12-16', ['How much did we spend?', 'And food?']),
      day('2026-12-10', ['Rent?']),
      day('2026-12-17', ['Today']),
    ];
    const m = await mount(
      <AskSessionsSheet
        visible
        onClose={vi.fn()}
        ownerId="u1"
        today="2026-12-17"
        space="g1"
        onOpen={onOpen}
        onDeleted={onDeleted}
      />,
    );
    expect(m.text()).toContain('How much did we spend?');
    expect(m.text()).not.toContain('Today');
    await m.press(/How much did we spend\?/);
    expect(onOpen).toHaveBeenCalledWith('2026-12-16', expect.any(String));

    const row = m.byLabel(/Rent\?/)!;
    await act(async () => {
      row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          button: 0,
          pointerType: 'mouse',
        } as PointerEventInit),
      );
      await new Promise((r) => setTimeout(r, 700));
    });
    await flush(3);

    h.confirm.mockResolvedValueOnce(false);
    await m.press(/Clear all/i);
    expect(h.clear).not.toHaveBeenCalled();
    tick();
    await m.press(/Clear all/i);
    await flush(3);
    expect(h.clear).toHaveBeenCalledWith('u1', '2026-12-17', 'g1');
    expect(onDeleted).toHaveBeenCalledWith(null);
    await m.unmount();
    vi.useRealTimers();
  });

  it('hidden or signed out reads nothing', async () => {
    const m = await mount(
      <AskSessionsSheet
        visible={false}
        onClose={vi.fn()}
        ownerId={null}
        today="2026-12-17"
        onOpen={vi.fn()}
      />,
    );
    expect(m.text()).toBe('');
    await m.unmount();
  });
});
