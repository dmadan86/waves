import { describe, expect, it, vi } from 'vitest';
import { SettleItemRow } from '@/components/settle/SettleBody';
import { html, text } from './render';

vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer-1',
  useAuth: () => ({ session: null, user: null }),
}));

describe('SettleBody item branches', () => {
  const flowRef = { current: {} } as never;
  it('shows error, busy and completed note states', () => {
    expect(
      text(
        <SettleItemRow
          item={{ kind: 'settle-error', text: 'Payment could not be saved' } as never}
          flowRef={flowRef}
        />,
      ),
    ).toContain('Payment could not be saved');
    expect(
      html(<SettleItemRow item={{ kind: 'settle-busy' } as never} flowRef={flowRef} />),
    ).not.toBe('');
    expect(
      text(
        <SettleItemRow
          item={{ kind: 'settle-note', text: 'All clear', done: true } as never}
          flowRef={flowRef}
        />,
      ),
    ).toContain('All clear');
    // The card form is the fixed "Everyone's square" card, whatever the note text.
    expect(
      text(
        <SettleItemRow
          item={{ kind: 'settle-note', text: 'ignored', done: true, card: true } as never}
          flowRef={flowRef}
        />,
      ),
    ).toContain('square');
  });
  it('folds payments between others behind Show, and lists them when open', () => {
    const row = {
      key: 'a-b',
      transfer: { from: 'a', to: 'b', amount: 12000n, currency: 'INR' },
      who: 'Asha pays Ravi',
      fromName: 'Asha',
      toName: 'Ravi',
      fromGhost: false,
      toGhost: false,
    };
    const fold = (open: boolean) =>
      text(
        <SettleItemRow
          item={
            {
              kind: 'settle-others',
              key: 'settle-others',
              rows: [row, { ...row, key: 'c-d' }],
              open,
              attached: false,
            } as never
          }
          flowRef={flowRef}
        />,
      );
    const closed = fold(false);
    expect(closed).toContain('2 payments between others');
    expect(closed).toContain('Show');
    expect(closed).not.toContain('Asha');
    const open = fold(true);
    expect(open).toContain('Hide');
    expect(open).toContain('Asha');
  });
});
