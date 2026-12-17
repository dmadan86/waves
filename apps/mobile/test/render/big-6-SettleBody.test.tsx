import { describe, expect, it } from 'vitest';
import { SettleItemRow, isSettleItem } from '@/components/settle/SettleBody';
import { text } from './render';

describe('SettleBody rows', () => {
  it('renders a settle note and identifies item kinds', () => {
    expect(
      text(
        <SettleItemRow
          item={
            { kind: 'settle-note', text: 'Everyone is settled', done: false, card: false } as never
          }
          flowRef={{ current: {} } as never}
        />,
      ),
    ).toContain('Everyone is settled');
    expect(isSettleItem({ kind: 'settle-error' })).toBe(true);
    expect(isSettleItem({ kind: 'unknown' })).toBe(false);
  });
});
